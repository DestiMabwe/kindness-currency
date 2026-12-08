import { describe, it, expect, vi, beforeEach } from 'vitest'

const chooseForSet = vi.fn()
const linkRecipient = vi.fn()
const checkRateLimit = vi.fn()
const getUser = vi.fn()

vi.mock('@/lib/redemptionEngine', () => ({ createRedemptionEngine: () => ({ chooseForSet, generatePin: vi.fn() }) }))
vi.mock('@/lib/couponSetRepository', () => ({ createCouponSetRepository: () => ({ linkRecipient }) }))
vi.mock('@/lib/giveRepository', () => ({ createGiveRepository: () => ({}) }))
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit,
  getCallerIp: vi.fn().mockResolvedValue('1.2.3.4'),
  RATE_LIMITS: { generatePinByCoupon: {}, generatePinByIp: {}, chooseGiftByIp: {} },
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({}) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser } }) }))
vi.mock('next/headers', () => ({ cookies: vi.fn() }))

const SET_ID = 'aaaaaaaa-0000-4000-8000-000000000001'
const SLOT = '2030-01-05T09:00:00.000Z'

async function loadAction(flagOn: boolean) {
  const { flags } = await import('@/lib/flags')
  Object.assign(flags, { expiryPledge: flagOn })
  return (await import('../actions')).chooseGiftAction
}

describe('chooseGiftAction', () => {
  beforeEach(() => {
    vi.resetModules()
    chooseForSet.mockReset().mockResolvedValue({ success: true, outcome: 'active' })
    linkRecipient.mockReset().mockResolvedValue({ success: true })
    checkRateLimit.mockReset().mockResolvedValue({ allowed: true })
    getUser.mockReset().mockResolvedValue({ data: { user: null } })
  })

  it('does nothing while the feature is off', async () => {
    const action = await loadAction(false)

    const result = await action({ setId: SET_ID, choice: 'declined' })

    expect(result.success).toBe(false)
    expect(chooseForSet).not.toHaveBeenCalled()
  })

  it('lets an anonymous recipient use now or decline without signing in', async () => {
    const action = await loadAction(true)

    await action({ setId: SET_ID, choice: 'active' })
    await action({ setId: SET_ID, choice: 'declined' })

    expect(chooseForSet).toHaveBeenCalledTimes(2)
    expect(linkRecipient).not.toHaveBeenCalled()
  })

  it('refuses to bank for a recipient who is not signed in, because the reminder email needs an account', async () => {
    const action = await loadAction(true)

    const result = await action({ setId: SET_ID, choice: 'banked', remindAt: SLOT })

    expect(result).toMatchObject({ success: false })
    expect(chooseForSet).not.toHaveBeenCalled()
  })

  it('links a signed-in recipient to the set when they bank it, then saves the choice', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    const action = await loadAction(true)

    await action({ setId: SET_ID, choice: 'banked', remindAt: SLOT })

    expect(linkRecipient).toHaveBeenCalledWith(SET_ID, 'user-1')
    expect(chooseForSet).toHaveBeenCalledWith({ setId: SET_ID, choice: 'banked', remindAt: SLOT })
  })

  it('stops a caller who is choosing too often', async () => {
    checkRateLimit.mockResolvedValue({ allowed: false })
    const action = await loadAction(true)

    const result = await action({ setId: SET_ID, choice: 'declined' })

    expect(result.success).toBe(false)
    expect(chooseForSet).not.toHaveBeenCalled()
  })
})
