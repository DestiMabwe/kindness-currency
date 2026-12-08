import { describe, it, expect, vi } from 'vitest'
import { createExpiryRepository } from '../expiryRepository'

type Result = { data: unknown; error: unknown }

/** A recording fake of the slice of the Supabase builder this repository uses. */
function makeSupabase(result: Result = { data: null, error: null }, rpcResult: Result = { data: null, error: null }) {
  const calls: { method: string; args: unknown[] }[] = []
  const chain: Record<string, unknown> = {}
  for (const method of ['select', 'update', 'eq', 'is', 'not', 'lt', 'gt', 'order', 'limit', 'in', 'returns']) {
    chain[method] = (...args: unknown[]) => (calls.push({ method, args }), chain)
  }
  chain.then = (resolve: (r: Result) => unknown) => resolve(result)
  const rpc = vi.fn().mockResolvedValue(rpcResult)
  return { supabase: { from: vi.fn(() => chain), rpc }, calls, rpc }
}

describe('expiryRepository', () => {
  it('claims a set through the atomic database function and reads its counts back', async () => {
    const { supabase, rpc } = makeSupabase(undefined, {
      data: { result: 'claimed', unredeemed: 5, total: 8, reference: 'kc_ref_1' },
      error: null,
    })

    const claim = await createExpiryRepository(supabase as never).claimExpiredSet({
      setId: 's1',
      pledgeMinor: 299,
      pledgeCurrency: 'USD',
      orderId: 'o1',
      paidCents: 10000,
    })

    expect(rpc).toHaveBeenCalledWith('claim_expired_set', {
      p_set_id: 's1',
      p_pledge_minor: 299,
      p_pledge_currency: 'USD',
      p_order_id: 'o1',
      p_paid_cents: 10000,
    })
    expect(claim).toEqual({ result: 'claimed', unredeemed: 5, total: 8, refundTransactionReference: 'kc_ref_1' })
  })

  it('treats a database error or an unreadable answer as skipped, so nothing is refunded on a guess', async () => {
    const failing = makeSupabase(undefined, { data: null, error: { message: 'boom' } })
    expect(await createExpiryRepository(failing.supabase as never).claimExpiredSet({ setId: 's', pledgeMinor: 1, pledgeCurrency: 'USD', orderId: 'o', paidCents: 1 })).toEqual({ result: 'skipped' })

    const garbled = makeSupabase(undefined, { data: { result: 'claimed' }, error: null })
    expect(await createExpiryRepository(garbled.supabase as never).claimExpiredSet({ setId: 's', pledgeMinor: 1, pledgeCurrency: 'USD', orderId: 'o', paidCents: 1 })).toEqual({ result: 'skipped' })
  })

  it('lets only one caller win the right to send a refund', async () => {
    const won = makeSupabase({ data: [{ id: 'r1' }], error: null })
    expect(await createExpiryRepository(won.supabase as never).markRefundAttempted('s1')).toBe(true)
    expect(won.calls).toEqual(
      expect.arrayContaining([
        { method: 'eq', args: ['coupon_set_id', 's1'] },
        { method: 'is', args: ['attempted_at', null] },
        { method: 'eq', args: ['status', 'pending'] },
      ])
    )

    const lost = makeSupabase({ data: [], error: null })
    expect(await createExpiryRepository(lost.supabase as never).markRefundAttempted('s1')).toBe(false)
  })

  it('lists expired, paid, still-unpledged sets with what the giver paid and in which region', async () => {
    const { supabase, calls } = makeSupabase({
      data: [
        {
          id: 's1',
          recipient_choice: 'banked',
          templates: { slug: 'mothers_day' },
          purchased_instances: [{ order_id: 'o1', paid_cents: 10000, orders: { region: 'US' } }],
        },
        {
          id: 's2',
          recipient_choice: 'declined',
          templates: [{ slug: 'birthday' }],
          purchased_instances: [{ order_id: 'o2', paid_cents: 5000, orders: { region: 'ZA' } }],
        },
      ],
      error: null,
    })

    const candidates = await createExpiryRepository(supabase as never).findExpiredCandidates(new Date('2026-01-13T13:00:00Z'))

    expect(candidates).toEqual([{ setId: 's1', templateSlug: 'mothers_day', orderId: 'o1', paidCents: 10000, region: 'US' }])
    expect(calls).toEqual(expect.arrayContaining([{ method: 'lt', args: ['expiry_date', '2026-01-13'] }, { method: 'is', args: ['pledged_at', null] }]))
  })

  it('settles a pending refund from the Paystack outcome, and only while it is still pending', async () => {
    const { supabase, calls } = makeSupabase()
    const repo = createExpiryRepository(supabase as never)

    await repo.settleRefund('3018', 'failed', 'Bank rejected it')

    expect(calls).toEqual(
      expect.arrayContaining([
        { method: 'update', args: [expect.objectContaining({ status: 'failed', failure_reason: 'Bank rejected it' })] },
        { method: 'eq', args: ['paystack_refund_id', '3018'] },
        { method: 'eq', args: ['status', 'pending'] },
      ])
    )
  })
})

