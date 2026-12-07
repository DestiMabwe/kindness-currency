'use client'

import Image from 'next/image'
import { CouponBook } from '@/components/coupon/CouponBook'
import { CouponCardHero } from '@/components/coupon/CouponCardHero'
import { couponsFromTemplate } from '@/hooks/useCouponSetBuilder'
import { templateVisuals, type TemplateSlug } from '@/constants/designTokens'
import { ctaCopy } from '@/constants/ctaCopy'
import type { TemplateWithCoupons } from '@/lib/templateRepository'

// How many of the template's coupons sit behind the cover before the "more inside" page.
const SAMPLE_COUPON_COUNT = 3

/**
 * The picture area of a live template's card: the cover is page 1 of a swipeable book, with a few of
 * the template's own coupons behind it, so a buyer can feel the value before reaching the title and
 * the pay button. Tapping the cover still selects the template, exactly as the plain cover did.
 * Every page shares one frame (CouponBook's `frame`), so the borders are equal on all of them.
 */
export function TemplateCoverBook({
  template,
  coverImageSrc,
  onSelect,
}: {
  template: TemplateWithCoupons
  coverImageSrc: string
  onSelect: (template: TemplateWithCoupons) => void
}) {
  const visuals = templateVisuals[template.slug as TemplateSlug]
  const coupons = couponsFromTemplate(template)
  const samples = coupons.slice(0, SAMPLE_COUPON_COUNT)
  const moreCount = coupons.length - samples.length

  const slides = [
    <button key="cover" type="button" onClick={() => onSelect(template)} className="relative block h-full w-full overflow-hidden rounded-xl">
      <Image src={coverImageSrc} alt={template.name} fill sizes="100vw" className="object-cover" />
    </button>,
    ...samples.map((coupon) => (
      // A container, with the ticket's sizing unit set to this box's own width: the ticket's text, stub and
      // picture are sized for a ticket about 92% of the window wide, so without this they overflow and
      // get cut off in a card that is narrower than the window (any desktop screen).
      <div key={coupon.id} className="h-full w-full" style={{ containerType: 'inline-size', ['--card-unit' as string]: 'calc(1cqw / 0.92)' }}>
        <CouponCardHero
          serviceTitle={coupon.serviceTitle}
          microCopy={coupon.microCopy}
          finePrint={coupon.finePrint}
          backgroundColor={coupon.backgroundColor}
          backgroundEffect={coupon.backgroundEffect}
          status="sent"
          accent={visuals.accent}
          motif={visuals.motif}
          imageSrc={visuals.imageSrc}
          expiresAt={null}
          fill
        />
      </div>
    )),
    ...(moreCount > 0
      ? [
          <div
            key="more"
            className="flex h-full w-full items-center justify-center rounded-xl border-2 border-dashed text-center text-xl font-bold italic"
            style={{ borderColor: visuals.accent, color: visuals.accent, fontFamily: 'var(--font-playfair)' }}
          >
            {ctaCopy.couponBookMoreInside(moreCount)}
          </div>,
        ]
      : []),
  ]

  return (
    <div className="relative aspect-[1748/1240] w-full" style={{ backgroundColor: visuals.tint }}>
      <CouponBook label={`${template.name} coupons`} slides={slides} deck frame />
    </div>
  )
}
