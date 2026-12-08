import { z } from 'zod'

// Status enums
export const CouponSetStatusSchema = z.enum(['draft', 'sent', 'viewed'])
// 'viewed' is the stored name for "opened". 'declined' and 'expired_pledged' are set for a whole set at
// once (see recipient_choose_set / claim_expired_set); the recipient's use-now / bank choice lives on the set.
export const CouponStatusSchema = z.enum(['sent', 'viewed', 'redeemed', 'declined', 'expired_pledged'])
export const RecipientChoiceSchema = z.enum(['active', 'banked', 'declined'])
export const RefundStatusSchema = z.enum(['pending', 'refunded', 'failed'])

// Stable UI enums
export const FontChoiceSchema = z.enum(['playfair', 'dm-sans'])
export const BackgroundEffectSchema = z.enum(['none', 'confetti', 'sparkle', 'soft-glow'])

// Keeps the message screen a brief, standalone moment rather than a wall of text.
export const SENDER_MESSAGE_MAX_LENGTH = 500

// Coupon set mutation schema — template_id replaces template_type enum
export const CouponSetMutationSchema = z.object({
  template_id: z.string().uuid(),
  sender_name: z.string().min(1),
  recipient_name: z.string().min(1),
  expiry_date: z.string().date().optional(),
  sender_message: z.string().max(SENDER_MESSAGE_MAX_LENGTH).optional(),
})

// Longest seeded service_title is 31 chars ("One Birthday Meal, Your Choice"); this caps
// input at 40 so CouponCardHero's fixed-height layout never has to silently overflow.
export const SERVICE_TITLE_MAX_LENGTH = 40

// Longest seeded micro_copy/fine_print (across every bundle template and single-use gesture) are
// 58 and 48 chars respectively; these cap input with the same generous-but-bounded headroom as
// SERVICE_TITLE_MAX_LENGTH — CouponCardHero's .subline/.finePrint also carry a matching CSS
// line-clamp as a backstop for any already-saved content longer than these caps allow.
export const MICRO_COPY_MAX_LENGTH = 80
export const FINE_PRINT_MAX_LENGTH = 60

// Individual coupon mutation schema
export const CouponMutationSchema = z.object({
  service_title: z.string().min(1).max(SERVICE_TITLE_MAX_LENGTH),
  micro_copy: z.string().max(MICRO_COPY_MAX_LENGTH).optional(),
  fine_print: z.string().max(FINE_PRINT_MAX_LENGTH).optional(),
  font_choice: FontChoiceSchema,
  background_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  background_effect: BackgroundEffectSchema,
})

// Recipient's chosen reminder cadence — sent by the /api/cron/send-reminders job via reminderEngine/reminderRepository
export const ReminderFrequencySchema = z.enum(['biweekly', 'monthly', 'quarterly'])

// Recipient taps "Generate Redemption PIN" — RedemptionEngine parses this before touching the database
export const GeneratePinInputSchema = z.object({
  couponId: z.string().uuid(),
})

// The recipient's choice for the whole set. Banking must carry the reminder slot (a UTC instant).
export const RecipientChoiceInputSchema = z.discriminatedUnion('choice', [
  z.object({ setId: z.string().uuid(), choice: z.literal('active') }),
  z.object({ setId: z.string().uuid(), choice: z.literal('declined') }),
  z.object({ setId: z.string().uuid(), choice: z.literal('banked'), remindAt: z.string().datetime() }),
])

// Sender enters the PIN the recipient gave them — RedemptionEngine parses every payload through
// this before touching the database
export const RedeemCouponInputSchema = z.object({
  couponId: z.string().uuid(),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be 4 digits'),
})

// Full save payload — the AuthGate save mutation parses this before writing coupon_sets + coupons.
// Bundle sets always send exactly 8; a single-use gesture set sends exactly 1 — both are valid.
export const SaveCouponSetInputSchema = CouponSetMutationSchema.extend({
  coupons: z.array(CouponMutationSchema.extend({ sort_order: z.number().int().min(1) })).min(1).max(8),
  // Set only by GestureFlow, true iff the sender went through the "Make This Gift Yours" paid
  // unlock for an otherwise-free gesture — see requiresPaymentForSend in couponSetRepository.ts.
  // Irrelevant for bundle templates (always paid) and gestures that are paid from the start.
  gesture_unlocked: z.boolean().optional(),
  // True iff the sender passed the builder's AgeGate for this template. Record-only: the repository
  // stamps coupon_sets.age_confirmed_at after a successful save and never rejects a save over it.
  age_confirmed: z.boolean().optional(),
})

// Derived types — never write parallel interfaces
export type CouponSetStatus = z.infer<typeof CouponSetStatusSchema>
export type CouponStatus = z.infer<typeof CouponStatusSchema>
export type RecipientChoice = z.infer<typeof RecipientChoiceSchema>
export type RefundStatus = z.infer<typeof RefundStatusSchema>
export type RecipientChoiceInput = z.infer<typeof RecipientChoiceInputSchema>
export type FontChoice = z.infer<typeof FontChoiceSchema>
export type BackgroundEffect = z.infer<typeof BackgroundEffectSchema>
export type CouponSetMutation = z.infer<typeof CouponSetMutationSchema>
export type CouponMutation = z.infer<typeof CouponMutationSchema>
export type GeneratePinInput = z.infer<typeof GeneratePinInputSchema>
export type RedeemCouponInput = z.infer<typeof RedeemCouponInputSchema>
export type ReminderFrequency = z.infer<typeof ReminderFrequencySchema>
export type SaveCouponSetInput = z.infer<typeof SaveCouponSetInputSchema>
