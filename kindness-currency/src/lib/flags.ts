// Phase 1 only. Flip to true only when a feature is explicitly approved beyond PRD Phase 1 scope.
export const flags = {
  animatedCouponReveals: false, // Phase 2
  scheduledDelivery: false, // Phase 2
  watermarkRemoval: false, // Phase 2
  corporateTier: false, // Phase 3
  bulkCreation: false, // Phase 3
  customBranding: false, // Phase 3
  analyticsDashboard: false, // Phase 3
  discountCodes: true, // approved 2026-11-25 — percentage-off codes at cart checkout; 100% = free order, no Paystack call
  // Off while Google OAuth branding verification is pending (homepage domain not yet verified in
  // Search Console) — hides "Continue with Google" in AuthGate and the Google mention in sign-in copy.
  // Flip to true once the consent screen shows our branding.
  googleSignIn: false,
  expiryPledge: false, // approved 2026-12-08 — receiver choices (use/bank/decline), expiry pledge, 80/20 refund; see PRD "Receiver Choices, Expiry Pledge and Refund"
  reminderEmails: true, // approved 2026-08-29 — sends reminder emails for the recipient's chosen cadence; see /api/cron/send-reminders
} as const
