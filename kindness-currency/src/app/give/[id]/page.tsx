import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import { ageGateCookieName } from '@/lib/ageGateCookie'
import { RecipientAgeGate } from '@/components/give/RecipientAgeGate'
import { createServiceClient } from '@/lib/supabase/service'
import { createClient } from '@/lib/supabase/server'
import { createGiveRepository, sortCouponsForDisplay } from '@/lib/giveRepository'
import { templateVisuals, resolveGiftVisual, type TemplateSlug } from '@/constants/designTokens'
import { ctaCopy } from '@/constants/ctaCopy'
import { RecipientCouponList } from '@/components/coupon/RecipientCouponList'
import { SaveToAccountBanner } from '@/components/shared/SaveToAccountBanner'
import { GiftUnwrapGate } from '@/components/give/GiftUnwrapGate'
import { GiftLetterStrip } from '@/components/give/GiftLetterStrip'
import { GiftReminderRow } from '@/components/give/GiftReminderRow'
import { GiftChoicePanel } from '@/components/give/GiftChoicePanel'
import { GiftExpiryCountdown } from '@/components/give/GiftExpiryCountdown'
import { flags } from '@/lib/flags'
import { SiteHeader } from '@/components/shared/SiteHeader'
import { linkRecipientAction, chooseGiftAction } from '@/app/give/[id]/actions'

// No per-set metadata here — every shared link uses the same sitewide branded card
// (public/opengraph-image.jpg) and the root layout's title/description, so sharing a
// coupon link always reinforces Kindness Currency itself rather than varying per gift.
export default async function GivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const repo = createGiveRepository(createServiceClient())
  const giveData = await repo.getCouponSetForRecipient(id)

  if (!giveData) notFound()

  // Server-enforced 18+ gate: for an age-restricted set with no age cookie, return before anything
  // about the gift (names, message, coupons) is rendered, and before markOpened — so the sender
  // isn't told it was "opened" when nothing was shown. Touches no payment code; /give is post-payment.
  if (giveData.is_age_restricted) {
    const cookieStore = await cookies()
    if (!cookieStore.has(ageGateCookieName(id))) return <RecipientAgeGate setId={id} />
  }

  const hasVisitedBefore = !!giveData.opened_at
  await repo.markOpened(id)

  const authClient = await createClient()
  const {
    data: { user },
  } = await authClient.auth.getUser()

  // resolveGiftVisual (not a direct templateVisuals lookup) since template_slug can be a
  // single-use gesture slug ('relief', 'attention', etc.), not just a bundle template — a direct
  // lookup returns undefined for those and crashes the page. imageSrc has no gesture equivalent
  // (gestures have no staged cover photo), so it's looked up separately and passed through as
  // null for a gesture — CouponCardHero already falls back to the motif icon in that case.
  const visuals = resolveGiftVisual(giveData.template_slug)
  const imageSrc = templateVisuals[giveData.template_slug as TemplateSlug]?.imageSrc ?? null
  const coupons = sortCouponsForDisplay(giveData.coupons)

  // Receiver choices + expiry countdown (flags.expiryPledge). A declined gift shows no countdown, and a
  // gift that already passed its expiry offers no choices.
  const isDeclined = giveData.recipient_choice === 'declined' || coupons.some((c) => c.status === 'declined')
  const hasExpired = coupons.some((c) => c.status === 'expired_pledged')
  const showChoices = flags.expiryPledge && !hasExpired
  const showCountdown = flags.expiryPledge && !isDeclined

  return (
    <GiftUnwrapGate
      senderName={giveData.sender_name}
      senderMessage={giveData.sender_message}
      accent={visuals.accent}
      hasVisitedBefore={hasVisitedBefore}
    >
      <div className="flex min-h-screen flex-col pb-10">
        <SiteHeader />
        <div
          className="px-6 pt-7 pb-7 text-center text-white"
          style={{ background: `linear-gradient(160deg, ${visuals.accent}, #1A1A2E)` }}
        >
          <div className="text-xs tracking-[0.16em] uppercase opacity-80">A gift for you</div>
          <h1 className="mt-3 text-3xl leading-[1.12] font-extrabold italic" style={{ fontFamily: 'var(--font-playfair)' }}>
            For {giveData.recipient_name},
          </h1>
          <div className="mt-0.5 text-lg font-medium italic opacity-90" style={{ fontFamily: 'var(--font-playfair)' }}>
            with love from {giveData.sender_name} ♥
          </div>
          <div className="mx-auto mt-3.5 max-w-[280px] text-[13px] leading-relaxed opacity-85">
            {ctaCopy.recipientHeroSubtext(coupons.length)}
          </div>
          <GiftLetterStrip senderName={giveData.sender_name} senderMessage={giveData.sender_message} accent={visuals.accent} />
        </div>

        <SaveToAccountBanner
          setId={giveData.id}
          isLoggedIn={!!user}
          alreadyLinked={giveData.recipient_user_id === user?.id}
          linkAction={linkRecipientAction}
          redirectTo={`/give/${giveData.id}`}
          storageScope="recipient"
        />

        {showChoices && (
          <GiftChoicePanel
            setId={giveData.id}
            senderName={giveData.sender_name}
            initialChoice={isDeclined ? 'declined' : giveData.recipient_choice}
            initialBankedAt={giveData.banked_reminder_at}
            isLoggedIn={!!user}
            redirectTo={`/give/${giveData.id}`}
            chooseAction={chooseGiftAction}
          />
        )}
        {showCountdown && <GiftExpiryCountdown expiryDate={giveData.expiry_date} now={new Date()} />}

        <GiftReminderRow
          setId={giveData.id}
          couponCount={coupons.length}
          initialReminderFrequency={giveData.reminder_frequency}
          isLoggedIn={!!user}
          alreadyLinked={giveData.recipient_user_id === user?.id}
          linkRecipientAction={linkRecipientAction}
          redirectTo={`/give/${giveData.id}`}
        />

        <RecipientCouponList
          initialCoupons={coupons}
          senderName={giveData.sender_name}
          accent={visuals.accent}
          motif={visuals.motif}
          imageSrc={imageSrc}
          expiresAt={giveData.expiry_date}
        />

        <div className="mx-4 mt-6 rounded-[20px] bg-[#1A1A2E] p-5 text-center">
          <div className="text-lg font-bold text-white italic" style={{ fontFamily: 'var(--font-playfair)' }}>
            {ctaCopy.recipientConversionHeading}
          </div>
          <div className="mt-1.5 text-[12.5px] text-white/70">{ctaCopy.recipientConversionSubtext}</div>
          <a
            href="/create"
            className="mt-3.5 inline-block rounded-full bg-white px-[22px] py-3 font-sans text-sm font-bold text-[#1A1A2E]"
          >
            {ctaCopy.recipientConversionButton}
          </a>
        </div>
        <div className="pt-2.5 pb-1.5 text-center text-[10.5px] tracking-[0.05em] text-[#2C2C2C] opacity-80">
          Made with Kindness Currency
        </div>
      </div>
    </GiftUnwrapGate>
  )
}
