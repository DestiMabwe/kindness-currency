import { describe, it, expect, vi, beforeEach } from 'vitest'

const runExpiryJob = vi.fn()
vi.mock('@/lib/expiryJob', () => ({ runExpiryJob }))
vi.mock('@/lib/expiryRepository', () => ({ createExpiryRepository: vi.fn().mockReturnValue({}) }))
vi.mock('@/lib/paystack/client', () => ({ createPaystackClient: vi.fn().mockReturnValue({}) }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: vi.fn().mockReturnValue({}) }))

/** Flips the flag on the same module instance the route will import (resetModules gives it a fresh one). */
async function setFlag(value: boolean) {
  const { flags } = await import('@/lib/flags')
  Object.assign(flags, { expiryPledge: value })
}

const authorized = () =>
  new Request('https://example.com/api/cron/expire-coupons', { headers: { authorization: 'Bearer test-secret' } })

describe('GET /api/cron/expire-coupons', () => {
  beforeEach(() => {
    vi.resetModules()
    runExpiryJob.mockReset()
    process.env.CRON_SECRET = 'test-secret'
    process.env.PAYSTACK_SECRET_KEY = 'sk_test_123'
  })

  it('rejects a request without the correct bearer secret', async () => {
    await setFlag(true)
    const { GET } = await import('../route')

    const response = await GET(new Request('https://example.com/api/cron/expire-coupons'))

    expect(response.status).toBe(401)
    expect(runExpiryJob).not.toHaveBeenCalled()
  })

  it('does nothing at all while the expiry pledge feature is off, so no refund can fire before release', async () => {
    await setFlag(false)
    const { GET } = await import('../route')

    const response = await GET(authorized())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ disabled: true })
    expect(runExpiryJob).not.toHaveBeenCalled()
  })

  it('runs the expiry job and reports its counts when the feature is on', async () => {
    await setFlag(true)
    runExpiryJob.mockResolvedValue({ claimed: 2, skipped: 0, exempt: 1, refundsSent: 2, refundsFailed: 0 })
    const { GET } = await import('../route')

    const response = await GET(authorized())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ claimed: 2, skipped: 0, exempt: 1, refundsSent: 2, refundsFailed: 0 })
  })

  it('refuses to run, rather than pledge without refunding, when Paystack is not configured', async () => {
    await setFlag(true)
    delete process.env.PAYSTACK_SECRET_KEY
    const { GET } = await import('../route')

    const response = await GET(authorized())

    expect(response.status).toBe(500)
    expect(runExpiryJob).not.toHaveBeenCalled()
  })
})
