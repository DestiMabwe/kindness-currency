import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { isPricingRegion } from '@/lib/geoPricing'
import type { ClaimResult, ExpiredCandidate, ExpiryJobDeps, UnattemptedRefund } from '@/lib/expiryJob'

const MAX_SETS_PER_RUN = 200

const ClaimResponseSchema = z.object({
  result: z.literal('claimed'),
  unredeemed: z.number().int().min(1),
  total: z.number().int().min(1),
  reference: z.string().nullable(),
})

type Embedded<T> = T | T[] | null
const first = <T>(value: Embedded<T>): T | null => (Array.isArray(value) ? (value[0] ?? null) : value)

type CandidateRow = {
  id: string
  recipient_choice: string | null
  templates: Embedded<{ slug: string }>
  purchased_instances: { order_id: string; paid_cents: number | null; orders: Embedded<{ region: string | null }> }[]
}

type UnattemptedRow = {
  coupon_set_id: string
  paystack_reference: string
  coupon_sets: Embedded<{
    coupons: { status: string }[]
    purchased_instances: { paid_cents: number | null }[]
  }>
}

/** Service-role data access for the expiry job. Every write is conditional so a second run is a no-op. */
export type ExpiryRepository = ExpiryJobDeps['repo'] & {
  /** Applies Paystack's final word on a refund (from its webhook). Only ever moves a refund out of 'pending'. */
  settleRefund(paystackRefundId: string, outcome: 'refunded' | 'failed', reason?: string): Promise<void>
}

export function createExpiryRepository(supabase: SupabaseClient): ExpiryRepository {
  return {
    async settleRefund(paystackRefundId, outcome, reason) {
      await supabase
        .from('refunds')
        .update({
          status: outcome,
          ...(outcome === 'failed' ? { failure_reason: reason ?? 'failed_at_paystack' } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('paystack_refund_id', paystackRefundId)
        .eq('status', 'pending')
    },

    async findExpiredCandidates(now) {
      // An expiry date is the last open day, so a set is expired once its date is before today in UTC.
      const todayUtc = now.toISOString().slice(0, 10)
      const { data, error } = await supabase
        .from('coupon_sets')
        .select('id, recipient_choice, templates(slug), purchased_instances!inner(order_id, paid_cents, orders(region))')
        .not('expiry_date', 'is', null)
        .lt('expiry_date', todayUtc)
        .is('pledged_at', null)
        .gt('purchased_instances.paid_cents', 0)
        .order('expiry_date', { ascending: true })
        .limit(MAX_SETS_PER_RUN)
        .returns<CandidateRow[]>()

      if (error || !data) return []

      const candidates: ExpiredCandidate[] = []
      for (const row of data) {
        if (row.recipient_choice === 'declined') continue
        const template = first(row.templates)
        const instance = row.purchased_instances[0]
        if (!template || !instance) continue
        const region = first(instance.orders)?.region ?? null
        candidates.push({
          setId: row.id,
          templateSlug: template.slug,
          orderId: instance.order_id,
          paidCents: instance.paid_cents,
          region: isPricingRegion(region) ? region : null,
        })
      }
      return candidates
    },

    async claimExpiredSet(args): Promise<ClaimResult> {
      const { data, error } = await supabase.rpc('claim_expired_set', {
        p_set_id: args.setId,
        p_pledge_minor: args.pledgeMinor,
        p_pledge_currency: args.pledgeCurrency,
        p_order_id: args.orderId,
        p_paid_cents: args.paidCents,
      })
      if (error) {
        console.error('claim_expired_set failed', args.setId, error)
        return { result: 'skipped' }
      }
      const parsed = ClaimResponseSchema.safeParse(data)
      if (!parsed.success) return { result: 'skipped' }
      return {
        result: 'claimed',
        unredeemed: parsed.data.unredeemed,
        total: parsed.data.total,
        refundTransactionReference: parsed.data.reference,
      }
    },

    async setRefundAmount(setId, amountCents) {
      await supabase
        .from('refunds')
        .update({ amount_cents: amountCents, updated_at: new Date().toISOString() })
        .eq('coupon_set_id', setId)
        .eq('status', 'pending')
        .is('attempted_at', null)
    },

    async markRefundAttempted(setId) {
      const { data, error } = await supabase
        .from('refunds')
        .update({ attempted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('coupon_set_id', setId)
        .is('attempted_at', null)
        .eq('status', 'pending')
        .select('id')
      return !error && Array.isArray(data) && data.length > 0
    },

    async markRefundSent(setId, paystackRefundId) {
      await supabase
        .from('refunds')
        .update({ paystack_refund_id: paystackRefundId, updated_at: new Date().toISOString() })
        .eq('coupon_set_id', setId)
    },

    async markRefundFailed(setId, reason) {
      await supabase
        .from('refunds')
        .update({ status: 'failed', failure_reason: reason, updated_at: new Date().toISOString() })
        .eq('coupon_set_id', setId)
        .eq('status', 'pending')
    },

    async findUnattemptedRefunds(): Promise<UnattemptedRefund[]> {
      const { data, error } = await supabase
        .from('refunds')
        .select('coupon_set_id, paystack_reference, coupon_sets(coupons(status), purchased_instances(paid_cents))')
        .eq('status', 'pending')
        .is('attempted_at', null)
        .limit(MAX_SETS_PER_RUN)
        .returns<UnattemptedRow[]>()
      if (error || !data) return []

      const pending: UnattemptedRefund[] = []
      for (const row of data) {
        const set = first(row.coupon_sets)
        const paidCents = set?.purchased_instances[0]?.paid_cents
        if (!set || !paidCents) continue
        pending.push({
          setId: row.coupon_set_id,
          transactionReference: row.paystack_reference,
          paidCents,
          unredeemed: set.coupons.filter((c) => c.status === 'expired_pledged').length,
          total: set.coupons.length,
        })
      }
      return pending
    },
  }
}
