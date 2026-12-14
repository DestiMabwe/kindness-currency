/** A set with no expiry date never expires. The date is the last open day, ending 23:59:59 UTC. */
export function isExpired(expiryDate: string | null, now: Date): boolean {
  if (!expiryDate) return false
  const dayAfterExpiry = new Date(`${expiryDate}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000
  return now.getTime() >= dayAfterExpiry
}

/**
 * Splits what an order actually charged (after every discount) across its sets, in proportion to
 * their list prices. Floored, so the shares never add up to more than was charged: a refund can
 * never exceed money that was really received. A free order, or untrustworthy prices, allocate nothing.
 */
export function allocatePaidCents(amountCents: number, listPricesCents: number[]): number[] {
  const totalList = listPricesCents.reduce((sum, price) => sum + price, 0)
  if (amountCents <= 0 || totalList <= 0 || listPricesCents.some((price) => price < 0)) {
    return listPricesCents.map(() => 0)
  }
  return listPricesCents.map((price) => Math.floor((amountCents * price) / totalList))
}

/** Whole calendar days left in UTC, counting the expiry day itself (1 = today is the last day). 0 once expired; null for no expiry. */
export function daysLeft(expiryDate: string | null, now: Date): number | null {
  if (!expiryDate) return null
  if (isExpired(expiryDate, now)) return 0
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const expiryUtc = new Date(`${expiryDate}T00:00:00Z`).getTime()
  return Math.round((expiryUtc - todayUtc) / (24 * 60 * 60 * 1000)) + 1
}
