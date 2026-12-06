'use client'

import { useCallback, useState } from 'react'
import { CouponCardHero } from './CouponCardHero'
import { CouponBook } from './CouponBook'
import { RecipientPinModal } from '@/components/modals/RecipientPinModal'
import { sortCouponsForDisplay, type GiveCoupon } from '@/lib/giveRepository'
import { generatePinAction, getCouponStatusAction } from '@/app/give/[id]/actions'
import { ctaCopy } from '@/constants/ctaCopy'

export type RecipientCouponListProps = {
  initialCoupons: GiveCoupon[]
  senderName: string
  accent: string
  motif: string
  imageSrc: string | null
  expiresAt: string | null
  /** Age-restricted sets keep the plain slide, without the stacked-deck effect. */
  ageRestricted?: boolean
}

export function RecipientCouponList({
  initialCoupons,
  senderName,
  accent,
  motif,
  imageSrc,
  expiresAt,
  ageRestricted = false,
}: RecipientCouponListProps) {
  // Sorted once: a coupon redeemed mid-visit keeps its page, so the book doesn't shuffle under the reader.
  const [coupons, setCoupons] = useState(() => sortCouponsForDisplay(initialCoupons))
  const [redeemingId, setRedeemingId] = useState<string | null>(null)
  const [celebrating, setCelebrating] = useState(false)

  const redeemingCoupon = coupons.find((c) => c.id === redeemingId) ?? null

  const handleGenerate = useCallback(async () => {
    if (!redeemingId) return { success: false as const, error: ctaCopy.pinRateLimited }
    return generatePinAction(redeemingId)
  }, [redeemingId])

  const handlePollStatus = useCallback(async () => {
    if (!redeemingId) return null
    return getCouponStatusAction(redeemingId)
  }, [redeemingId])

  // The sender confirmed the PIN on their side — the poll saw the coupon flip to redeemed.
  const handleRedeemed = useCallback(() => {
    setCoupons((prev) => prev.map((c) => (c.id === redeemingId ? { ...c, status: 'redeemed' } : c)))
    setRedeemingId(null)
    setCelebrating(true)
  }, [redeemingId])

  const handleClose = useCallback(() => setRedeemingId(null), [])

  return (
    <>
      <CouponBook
        label="Your coupons"
        deck={!ageRestricted}
        slides={coupons.map((coupon) => (
          <CouponCardHero
            key={coupon.id}
            serviceTitle={coupon.service_title}
            microCopy={coupon.micro_copy}
            finePrint={coupon.fine_print}
            backgroundColor={coupon.background_color}
            backgroundEffect={coupon.background_effect}
            status={coupon.status}
            accent={accent}
            motif={motif}
            imageSrc={imageSrc}
            expiresAt={expiresAt}
            showRedeem
            fill
            onRedeem={() => setRedeemingId(coupon.id)}
          />
        ))}
      />

      {redeemingCoupon && (
        <RecipientPinModal
          couponTitle={redeemingCoupon.service_title}
          senderName={senderName}
          onGenerate={handleGenerate}
          onPollStatus={handlePollStatus}
          onRedeemed={handleRedeemed}
          onClose={handleClose}
        />
      )}

      {celebrating && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setCelebrating(false)}
          onKeyDown={(e) => e.key === 'Enter' && setCelebrating(false)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#1A1A2E]/62 p-7.5 backdrop-blur"
        >
          <div className="max-w-[300px] rounded-3xl bg-[#FFF8F0] px-6.5 py-8 text-center">
            <div className="text-[46px]" style={{ color: accent }}>
              ♥
            </div>
            <div className="mt-2.5 text-2xl font-extrabold text-[#1A1A2E] italic" style={{ fontFamily: 'var(--font-playfair)' }}>
              {ctaCopy.postRedemptionState}
            </div>
            <div className="mt-2.5 text-[13px] leading-relaxed text-[#2C2C2C] opacity-70">
              {`${senderName} can't wait. Enjoy every moment of it.`}
            </div>
            <button
              type="button"
              onClick={() => setCelebrating(false)}
              className="mt-5 rounded-full bg-[#1A1A2E] px-6.5 py-3 font-sans text-sm font-bold text-white"
            >
              Lovely ♥
            </button>
          </div>
        </div>
      )}
    </>
  )
}
