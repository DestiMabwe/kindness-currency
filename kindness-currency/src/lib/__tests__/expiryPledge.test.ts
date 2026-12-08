import { describe, it, expect } from 'vitest'
import { refundCents, isExpired, allocatePaidCents, daysLeft } from '../expiryPledge'

describe('refundCents', () => {
  it('refunds 80% of what was paid when no coupon was redeemed', () => {
    expect(refundCents({ paidCents: 10000, unredeemed: 8, total: 8 })).toBe(8000)
  })

  it('scales the refund down to the share of coupons still unredeemed', () => {
    expect(refundCents({ paidCents: 10000, unredeemed: 5, total: 8 })).toBe(5000)
  })

  it('never rounds up, so the giver is never refunded more than 80% of what was paid', () => {
    // 80% of 999 is 799.2; 5/8 of that is 499.5, which must floor to 499.
    expect(refundCents({ paidCents: 999, unredeemed: 5, total: 8 })).toBe(499)
  })

  it('refunds nothing for a free order, or when every coupon was redeemed', () => {
    expect(refundCents({ paidCents: 0, unredeemed: 8, total: 8 })).toBe(0)
    expect(refundCents({ paidCents: 10000, unredeemed: 0, total: 8 })).toBe(0)
  })

  it('refunds nothing when the counts make no sense, rather than guessing', () => {
    expect(refundCents({ paidCents: 10000, unredeemed: 3, total: 0 })).toBe(0)
    expect(refundCents({ paidCents: 10000, unredeemed: 9, total: 8 })).toBe(0)
    expect(refundCents({ paidCents: -500, unredeemed: 8, total: 8 })).toBe(0)
  })
})

describe('isExpired', () => {
  it('is false when the set has no expiry date, because no-expiry sets are exempt', () => {
    expect(isExpired(null, new Date('2030-01-01T00:00:00Z'))).toBe(false)
  })

  it('stays open for the whole expiry day in UTC', () => {
    expect(isExpired('2026-01-12', new Date('2026-01-12T23:59:59Z'))).toBe(false)
  })

  it('expires the moment the expiry day ends in UTC', () => {
    expect(isExpired('2026-01-12', new Date('2026-01-13T00:00:00Z'))).toBe(true)
  })
})

describe('allocatePaidCents', () => {
  it('splits what was actually charged across the sets in proportion to their list prices', () => {
    expect(allocatePaidCents(1000, [300, 700])).toEqual([300, 700])
    expect(allocatePaidCents(500, [300, 700])).toEqual([150, 350])
  })

  it('never allocates more than was charged, even when the split does not divide evenly', () => {
    const shares = allocatePaidCents(1000, [1, 1, 1])
    expect(shares).toEqual([333, 333, 333])
    expect(shares.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1000)
  })

  it('allocates nothing for a free order, so no refund can ever be claimed against it', () => {
    expect(allocatePaidCents(0, [300, 700])).toEqual([0, 0])
  })

  it('allocates nothing when the list prices cannot be trusted', () => {
    expect(allocatePaidCents(1000, [0, 0])).toEqual([0, 0])
    expect(allocatePaidCents(1000, [])).toEqual([])
  })
})

describe('daysLeft', () => {
  it('counts calendar days in UTC including the expiry day itself', () => {
    expect(daysLeft('2026-01-12', new Date('2026-01-10T10:00:00Z'))).toBe(3)
    expect(daysLeft('2026-01-12', new Date('2026-01-12T23:59:00Z'))).toBe(1)
  })

  it('is 0 once the expiry day is over, and null for a gift with no expiry', () => {
    expect(daysLeft('2026-01-12', new Date('2026-01-13T00:00:00Z'))).toBe(0)
    expect(daysLeft(null, new Date('2026-01-13T00:00:00Z'))).toBeNull()
  })
})
