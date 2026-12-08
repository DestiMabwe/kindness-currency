import { describe, it, expect, vi } from 'vitest'
import { runExpiryJob, type ExpiryJobDeps, type ExpiredCandidate } from '../expiryJob'

const NOW = new Date('2026-01-13T13:00:00Z')

const candidate = (overrides: Partial<ExpiredCandidate> = {}): ExpiredCandidate => ({
  setId: 'set-1',
  templateSlug: 'mothers_day',
  orderId: 'order-1',
  paidCents: 10000,
  region: 'US',
  ...overrides,
})

function makeDeps(candidates: ExpiredCandidate[], overrides: Partial<ExpiryJobDeps['repo']> = {}) {
  const repo: ExpiryJobDeps['repo'] = {
    findExpiredCandidates: vi.fn().mockResolvedValue(candidates),
    claimExpiredSet: vi.fn().mockResolvedValue({ result: 'claimed', unredeemed: 8, total: 8, refundTransactionReference: 'kc_ref_1' }),
    setRefundAmount: vi.fn().mockResolvedValue(undefined),
    markRefundAttempted: vi.fn().mockResolvedValue(true),
    markRefundSent: vi.fn().mockResolvedValue(undefined),
    markRefundFailed: vi.fn().mockResolvedValue(undefined),
    findUnattemptedRefunds: vi.fn().mockResolvedValue([]),
    ...overrides,
  }
  const paystack = { createRefund: vi.fn().mockResolvedValue({ success: true, refundId: '3018', status: 'pending' }) }
  return { deps: { repo, paystack } satisfies ExpiryJobDeps, repo, paystack }
}

describe('runExpiryJob', () => {
  it('pledges the set price in the currency the giver paid in, and refunds 80% of what they paid', async () => {
    const { deps, repo, paystack } = makeDeps([candidate()])

    const result = await runExpiryJob(deps, NOW)

    expect(repo.claimExpiredSet).toHaveBeenCalledWith({
      setId: 'set-1',
      pledgeMinor: 299,
      pledgeCurrency: 'USD',
      orderId: 'order-1',
      paidCents: 10000,
    })
    expect(repo.setRefundAmount).toHaveBeenCalledWith('set-1', 8000)
    expect(paystack.createRefund).toHaveBeenCalledWith({
      transactionReference: 'kc_ref_1',
      amountCents: 8000,
      merchantNote: 'Kindness Currency gift set-1',
    })
    expect(repo.markRefundSent).toHaveBeenCalledWith('set-1', '3018')
    expect(result).toMatchObject({ claimed: 1, refundsSent: 1, refundsFailed: 0 })
  })

  it('scales the refund down when some coupons were redeemed', async () => {
    const { deps, paystack } = makeDeps([candidate()], {
      claimExpiredSet: vi.fn().mockResolvedValue({ result: 'claimed', unredeemed: 5, total: 8, refundTransactionReference: 'kc_ref_1' }),
    })

    await runExpiryJob(deps, NOW)

    expect(paystack.createRefund).toHaveBeenCalledWith({
      transactionReference: 'kc_ref_1',
      amountCents: 5000,
      merchantNote: 'Kindness Currency gift set-1',
    })
  })

  it('leaves a set alone when nothing was paid for it or its order is unknown', async () => {
    const { deps, repo, paystack } = makeDeps([
      candidate({ setId: 'free', orderId: null, paidCents: null, region: null }),
      candidate({ setId: 'legacy', paidCents: null, region: null }),
      candidate({ setId: 'zero', paidCents: 0 }),
    ])

    const result = await runExpiryJob(deps, NOW)

    expect(repo.claimExpiredSet).not.toHaveBeenCalled()
    expect(paystack.createRefund).not.toHaveBeenCalled()
    expect(result).toMatchObject({ exempt: 3, claimed: 0 })
  })

  it('never calls Paystack for a set the database says was already handled or is declined', async () => {
    const { deps, paystack } = makeDeps([candidate()], {
      claimExpiredSet: vi.fn().mockResolvedValue({ result: 'skipped' }),
    })

    const result = await runExpiryJob(deps, NOW)

    expect(paystack.createRefund).not.toHaveBeenCalled()
    expect(result).toMatchObject({ claimed: 0, skipped: 1 })
  })

  it('records the reason when Paystack refuses a refund, and still processes the other sets', async () => {
    const { deps, repo, paystack } = makeDeps([candidate({ setId: 'a' }), candidate({ setId: 'b' })])
    paystack.createRefund.mockResolvedValueOnce({ success: false, error: 'Transaction not found' })

    const result = await runExpiryJob(deps, NOW)

    expect(repo.markRefundFailed).toHaveBeenCalledWith('a', 'Transaction not found')
    expect(repo.markRefundSent).toHaveBeenCalledWith('b', '3018')
    expect(result).toMatchObject({ claimed: 2, refundsSent: 1, refundsFailed: 1 })
  })

  it('does not send a refund another run has already attempted', async () => {
    const { deps, paystack } = makeDeps([candidate()], { markRefundAttempted: vi.fn().mockResolvedValue(false) })

    await runExpiryJob(deps, NOW)

    expect(paystack.createRefund).not.toHaveBeenCalled()
  })

  it('marks a refund that rounds down to nothing as failed instead of calling Paystack', async () => {
    const { deps, repo, paystack } = makeDeps([candidate({ paidCents: 1 })])

    await runExpiryJob(deps, NOW)

    expect(paystack.createRefund).not.toHaveBeenCalled()
    expect(repo.markRefundFailed).toHaveBeenCalledWith('set-1', 'nothing_to_refund')
  })

  it('sends a refund that was claimed but never attempted, such as after a crash', async () => {
    const { deps, paystack } = makeDeps([], {
      findUnattemptedRefunds: vi.fn().mockResolvedValue([
        { setId: 'crashed', transactionReference: 'kc_ref_9', paidCents: 10000, unredeemed: 4, total: 8 },
      ]),
    })

    const result = await runExpiryJob(deps, NOW)

    expect(paystack.createRefund).toHaveBeenCalledWith({
      transactionReference: 'kc_ref_9',
      amountCents: 4000,
      merchantNote: 'Kindness Currency gift crashed',
    })
    expect(result).toMatchObject({ refundsSent: 1 })
  })
})
