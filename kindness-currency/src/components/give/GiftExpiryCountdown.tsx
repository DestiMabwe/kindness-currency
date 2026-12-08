import { ctaCopy } from '@/constants/ctaCopy'
import { daysLeft } from '@/lib/expiryPledge'

function dateLabel(expiryDate: string): string {
  return new Date(`${expiryDate}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/**
 * Tells the recipient how long the gift is kept for, in warm words. Renders nothing for a gift with no
 * expiry date. Takes `now` as a prop so the server render and the client agree (no hydration mismatch).
 */
export function GiftExpiryCountdown({ expiryDate, now }: { expiryDate: string | null; now: Date }) {
  const remaining = daysLeft(expiryDate, now)
  if (!expiryDate || remaining === null) return null
  const label = dateLabel(expiryDate)

  return (
    <div className="mx-4 mt-4 rounded-2xl border border-[#1A1A2E]/8 bg-white px-4 py-3 text-center">
      {remaining === 0 ? (
        <div className="text-[13px] font-semibold text-[#1A1A2E]">{ctaCopy.giveCountdownPassed(label)}</div>
      ) : (
        <>
          <div className="text-[13.5px] font-bold text-[#1A1A2E]">{ctaCopy.giveCountdownHeading(label)}</div>
          <div className="mt-0.5 text-[12.5px] text-[#2C2C2C] opacity-75">
            {remaining === 1 ? ctaCopy.giveCountdownLastDay : ctaCopy.giveCountdownDaysLeft(remaining)}
          </div>
        </>
      )}
    </div>
  )
}
