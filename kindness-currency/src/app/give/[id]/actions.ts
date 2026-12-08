'use server'

import { cookies } from 'next/headers'
import { z } from 'zod'
import { ageGateCookieName, AGE_GATE_COOKIE_MAX_AGE_SECONDS } from '@/lib/ageGateCookie'
import { createRedemptionEngine } from '@/lib/redemptionEngine'
import { createCouponSetRepository } from '@/lib/couponSetRepository'
import { createGiveRepository } from '@/lib/giveRepository'
import { checkRateLimit, getCallerIp, RATE_LIMITS } from '@/lib/rateLimit'
import { createServiceClient } from '@/lib/supabase/service'
import { createClient } from '@/lib/supabase/server'
import { GeneratePinInputSchema, ReminderFrequencySchema, RecipientChoiceInputSchema } from '@/schemas/couponSchema'
import { ctaCopy } from '@/constants/ctaCopy'
import { flags } from '@/lib/flags'

/** Recipient taps "Generate Redemption PIN" — no login, so it's rate limited per coupon and per
 * IP. The sender confirms the PIN on their own tracking page (see profile/actions.ts). */
export async function generatePinAction(couponId: string) {
  const supabase = createServiceClient()

  const byCoupon = await checkRateLimit(supabase, `pin:coupon:${couponId}`, RATE_LIMITS.generatePinByCoupon)
  if (!byCoupon.allowed) return { success: false, error: ctaCopy.pinRateLimited } as const

  const byIp = await checkRateLimit(supabase, `pin:ip:${await getCallerIp()}`, RATE_LIMITS.generatePinByIp)
  if (!byIp.allowed) return { success: false, error: ctaCopy.pinRateLimited } as const

  return createRedemptionEngine(supabase).generatePin({ couponId })
}

/** Recipient tapped "I'm 18+, Continue →" on an age-restricted gift. Sets the per-set httpOnly cookie
 * the /give/[id] server component checks before sending any gift content. Self-declaration only. */
export async function confirmRecipientAgeAction(setId: string) {
  const parsed = z.string().uuid().safeParse(setId)
  if (!parsed.success) return { success: false } as const

  const cookieStore = await cookies()
  cookieStore.set(ageGateCookieName(parsed.data), '1', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/give/${parsed.data}`,
    maxAge: AGE_GATE_COOKIE_MAX_AGE_SECONDS,
  })
  return { success: true } as const
}

/** Polled by the recipient's PIN screen while a PIN is showing, to notice the sender's confirmation. */
export async function getCouponStatusAction(couponId: string) {
  const parsed = GeneratePinInputSchema.safeParse({ couponId })
  if (!parsed.success) return null
  return createGiveRepository(createServiceClient()).getCouponStatus(parsed.data.couponId)
}

export async function linkRecipientAction(setId: string) {
  const authClient = await createClient()
  const {
    data: { user },
  } = await authClient.auth.getUser()

  if (!user) return { success: false, error: 'Not logged in' } as const

  return createCouponSetRepository(createServiceClient()).linkRecipient(setId, user.id)
}

export async function setReminderFrequencyAction(setId: string, frequency: unknown) {
  const parsed = frequency === null ? { success: true as const, data: null } : ReminderFrequencySchema.safeParse(frequency)
  if (!parsed.success) return { success: false as const }

  return createGiveRepository(createServiceClient()).setReminderFrequency(setId, parsed.data)
}

/**
 * Recipient's choice for the whole set: use now, bank for later (needs a slot), or decline. No login
 * for use now / decline (the link is the capability, as for PINs), so it is rate limited per IP.
 * Banking needs a signed-in recipient, who is linked to the set here so the reminder email can reach them.
 */
export async function chooseGiftAction(input: unknown) {
  if (!flags.expiryPledge) return { success: false, error: ctaCopy.genericError } as const

  const supabase = createServiceClient()
  const limit = await checkRateLimit(supabase, `choose:ip:${await getCallerIp()}`, RATE_LIMITS.chooseGiftByIp)
  if (!limit.allowed) return { success: false, error: ctaCopy.pinRateLimited } as const

  const parsed = RecipientChoiceInputSchema.safeParse(input)
  if (parsed.success && parsed.data.choice === 'banked') {
    const authClient = await createClient()
    const {
      data: { user },
    } = await authClient.auth.getUser()
    if (!user) return { success: false, error: ctaCopy.bankNeedsLogin } as const

    const linked = await createCouponSetRepository(supabase).linkRecipient(parsed.data.setId, user.id)
    if (!linked.success) return { success: false, error: ctaCopy.genericError } as const
  }

  return createRedemptionEngine(supabase).chooseForSet(input)
}
