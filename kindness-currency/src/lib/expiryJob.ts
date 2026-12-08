import { refundCents } from '@/lib/expiryPledge'
import { priceForSlug } from '@/lib/pricing'
import { REGION_CURRENCY, type PricingRegion } from '@/lib/geoPricing'
import type { CreateRefundParams, CreateRefundResult } from '@/lib/paystack/client'

/** One expired set the job might act on, with what the giver actually paid for it. */
export type ExpiredCandidate = {
  setId: string
  templateSlug: string
  orderId: string | null
  /** The share of the order's real charge (after discounts) that this set cost; null for unpaid or pre-migration sets. */
  paidCents: number | null
  /** The currency region the giver paid in; null for pre-migration orders. */
  region: PricingRegion | null
}

export type ClaimResult =
  | { result: 'skipped' }
  | { result: 'claimed'; unredeemed: number; total: number; refundTransactionReference: string | null }

export type UnattemptedRefund = { setId: string; transactionReference: string; paidCents: number; unredeemed: number; total: number }

export type ExpiryJobDeps = {
  repo: {
    findExpiredCandidates(now: Date): Promise<ExpiredCandidate[]>
    /** Atomic and idempotent: the database flips the coupons, records the pledge and creates the single pending refund row. */
    claimExpiredSet(args: { setId: string; pledgeMinor: number; pledgeCurrency: string; orderId: string; paidCents: number }): Promise<ClaimResult>
    setRefundAmount(setId: string, amountCents: number): Promise<void>
    /** True only for the one caller that wins the right to send this refund to Paystack. */
    markRefundAttempted(setId: string): Promise<boolean>
    markRefundSent(setId: string, paystackRefundId: string): Promise<void>
    markRefundFailed(setId: string, reason: string): Promise<void>
    findUnattemptedRefunds(): Promise<UnattemptedRefund[]>
  }
  paystack: { createRefund(params: CreateRefundParams): Promise<CreateRefundResult> }
}

export type ExpiryJobResult = { claimed: number; skipped: number; exempt: number; refundsSent: number; refundsFailed: number }

/**
 * Pledges every expired, unredeemed, non-declined set that was paid for, then refunds 80% of what was
 * paid (scaled to the unredeemed coupons) through Paystack. Sets with nothing paid are exempt: there is
 * nothing to refund and no price to pledge. The recipient is never charged.
 *
 * Safe to run repeatedly or concurrently: the database claim happens once per set, and a refund is
 * only ever sent by the single run that wins markRefundAttempted. A refund that was attempted but
 * never confirmed is deliberately NOT retried here (it may already have reached Paystack).
 */
export async function runExpiryJob(deps: ExpiryJobDeps, now: Date): Promise<ExpiryJobResult> {
  const result: ExpiryJobResult = { claimed: 0, skipped: 0, exempt: 0, refundsSent: 0, refundsFailed: 0 }

  const sendRefund = async (setId: string, transactionReference: string, amountCents: number) => {
    if (amountCents <= 0) {
      await deps.repo.markRefundFailed(setId, 'nothing_to_refund')
      result.refundsFailed++
      return
    }
    await deps.repo.setRefundAmount(setId, amountCents)
    if (!(await deps.repo.markRefundAttempted(setId))) return

    // The merchant note ties every refund in the Paystack dashboard back to its gift.
    const refund = await deps.paystack.createRefund({ transactionReference, amountCents, merchantNote: `Kindness Currency gift ${setId}` })
    if (refund.success) {
      await deps.repo.markRefundSent(setId, refund.refundId)
      result.refundsSent++
    } else {
      await deps.repo.markRefundFailed(setId, refund.error)
      result.refundsFailed++
    }
  }

  const candidates = await deps.repo.findExpiredCandidates(now)
  for (const candidate of candidates) {
    const { orderId, paidCents, region } = candidate
    const price = region ? priceForSlug(candidate.templateSlug, region) : null
    if (!orderId || !paidCents || paidCents <= 0 || !region || price === null) {
      result.exempt++
      continue
    }

    const claim = await deps.repo.claimExpiredSet({
      setId: candidate.setId,
      pledgeMinor: Math.round(price * 100),
      pledgeCurrency: REGION_CURRENCY[region].code,
      orderId,
      paidCents,
    })
    if (claim.result === 'skipped') {
      result.skipped++
      continue
    }
    result.claimed++

    if (claim.refundTransactionReference) {
      await sendRefund(
        candidate.setId,
        claim.refundTransactionReference,
        refundCents({ paidCents, unredeemed: claim.unredeemed, total: claim.total })
      )
    }
  }

  // A claim whose refund was never sent (the run died between the claim and the Paystack call).
  for (const pending of await deps.repo.findUnattemptedRefunds()) {
    await sendRefund(pending.setId, pending.transactionReference, refundCents(pending))
  }

  return result
}
