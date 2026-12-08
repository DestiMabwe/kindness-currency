import type { SupabaseClient } from '@supabase/supabase-js'
import type { CouponStatus, FontChoice, BackgroundEffect, ReminderFrequency, RecipientChoice } from '@/schemas/couponSchema'
import { flags } from '@/lib/flags'

export type GiveCoupon = {
  id: string
  sort_order: number
  service_title: string
  micro_copy: string | null
  fine_print: string | null
  font_choice: FontChoice
  background_color: string | null
  background_effect: BackgroundEffect
  status: CouponStatus
}

export type GiveCouponSet = {
  id: string
  sender_name: string
  recipient_name: string
  // A bundle template slug (e.g. 'mothers_day') or a single-use gesture slug (e.g. 'relief') —
  // deliberately not the narrower TemplateSlug type, which only covers bundle templates and would
  // misrepresent a gesture slug. See resolveGiftVisual in designTokens.ts, which accepts either.
  template_slug: string
  /** Drives the server-enforced 18+ gate on /give/[id] — see RecipientAgeGate. */
  is_age_restricted: boolean
  expiry_date: string | null
  recipient_user_id: string | null
  sender_message: string | null
  opened_at: string | null
  reminder_frequency: ReminderFrequency | null
  /** Whole-set choice: use now, banked, or declined; null until the recipient chooses. Needs flags.expiryPledge. */
  recipient_choice: RecipientChoice | null
  banked_reminder_at: string | null
  coupons: GiveCoupon[]
}

type CouponSetRow = {
  id: string
  sender_name: string
  recipient_name: string
  expiry_date: string | null
  recipient_user_id: string | null
  sender_message: string | null
  opened_at: string | null
  reminder_frequency: ReminderFrequency | null
  recipient_choice?: RecipientChoice | null
  banked_reminder_at?: string | null
  templates: { slug: string; is_age_restricted: boolean } | { slug: string; is_age_restricted: boolean }[] | null
  coupons: GiveCoupon[]
}

/** Redeemed coupons sink to the bottom so the recipient's remaining coupons stay prominent. */
export function sortCouponsForDisplay<T extends { status: CouponStatus; sort_order: number }>(coupons: T[]): T[] {
  return [...coupons].sort((a, b) => {
    if (a.status === 'redeemed' && b.status !== 'redeemed') return 1
    if (a.status !== 'redeemed' && b.status === 'redeemed') return -1
    return a.sort_order - b.sort_order
  })
}

export function createGiveRepository(supabase: SupabaseClient) {
  return {
    /**
     * Reads everything the recipient page needs for /give/[id]. Deliberately
     * never selects any PIN hash (coupon_sets.pin_code, redemption_otps) — this
     * is the only read path for anonymous recipients, so the query itself
     * enforces that no PIN hash ever leaves the database.
     */
    async getCouponSetForRecipient(id: string): Promise<GiveCouponSet | null> {
      // A plain string (not a literal union) so the client doesn't try to type-parse the conditional.
      const columns: string = flags.expiryPledge
        ? 'id, sender_name, recipient_name, expiry_date, recipient_user_id, sender_message, opened_at, reminder_frequency, recipient_choice, banked_reminder_at, templates(slug, is_age_restricted), coupons(id, sort_order, service_title, micro_copy, fine_print, font_choice, background_color, background_effect, status)'
        : 'id, sender_name, recipient_name, expiry_date, recipient_user_id, sender_message, opened_at, reminder_frequency, templates(slug, is_age_restricted), coupons(id, sort_order, service_title, micro_copy, fine_print, font_choice, background_color, background_effect, status)'
      const { data, error } = await supabase.from('coupon_sets').select(columns)
        .eq('id', id)
        .single<CouponSetRow>()

      if (error) console.error('getCouponSetForRecipient failed', id, error)
      if (error || !data) return null

      const template = Array.isArray(data.templates) ? data.templates[0] : data.templates
      if (!template) {
        console.error('getCouponSetForRecipient: row loaded but templates embed was empty', id, JSON.stringify(data))
        return null
      }

      return {
        id: data.id,
        sender_name: data.sender_name,
        recipient_name: data.recipient_name,
        expiry_date: data.expiry_date,
        recipient_user_id: data.recipient_user_id,
        sender_message: data.sender_message,
        opened_at: data.opened_at,
        reminder_frequency: data.reminder_frequency,
        recipient_choice: data.recipient_choice ?? null,
        banked_reminder_at: data.banked_reminder_at ?? null,
        template_slug: template.slug,
        is_age_restricted: template.is_age_restricted,
        coupons: [...data.coupons].sort((a, b) => a.sort_order - b.sort_order),
      }
    },

    /**
     * Current status of one coupon — the recipient's PIN screen polls this to notice the sender
     * confirming the PIN. Selects status only, nothing else about the coupon or its set.
     */
    async getCouponStatus(couponId: string): Promise<CouponStatus | null> {
      const { data, error } = await supabase
        .from('coupons')
        .select('status')
        .eq('id', couponId)
        .single<{ status: CouponStatus }>()
      return error || !data ? null : data.status
    },

    /**
     * Records the moment the recipient first loaded this link — closes the
     * loop for the sender even without a redemption. Conditioned on
     * opened_at still being null so repeat visits never overwrite the
     * original timestamp; safe to call on every page load.
     */
    async markOpened(id: string): Promise<void> {
      await supabase.from('coupon_sets').update({ opened_at: new Date().toISOString() }).eq('id', id).is('opened_at', null)
    },

    /**
     * Stores the recipient's chosen reminder cadence, or clears it (null) if
     * they turn reminders off. Read by reminderRepository.findDueReminders
     * on each /api/cron/send-reminders run.
     */
    async setReminderFrequency(id: string, frequency: ReminderFrequency | null): Promise<{ success: true } | { success: false }> {
      const { error } = await supabase.from('coupon_sets').update({ reminder_frequency: frequency }).eq('id', id)
      return error ? { success: false } : { success: true }
    },
  }
}
