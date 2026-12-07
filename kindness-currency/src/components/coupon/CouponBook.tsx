'use client'

import { useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'

export type CouponBookProps = {
  /** One entry per page. Each fills the full width, so only one is ever in view. */
  slides: ReactNode[]
  /** Names the region for screen readers, e.g. "Your coupons". */
  label: string
  /** Stacked-deck swipe: the next coupon waits behind the current one and rises into place. Off by default, so existing books keep the plain slide. */
  deck?: boolean
  /** Fill the height the parent gives it, every page in the same box with the same inset on all four sides, and the controls laid over the pages instead of below. For a book that sits inside a card. */
  frame?: boolean
}

// One inset for all four sides of every page, so no page shows a thicker border than another.
const FRAME_INSET = '10px'

// How a page looks at `offset` pages from the one in view (0 = in view, 1 = next, -1 = just swiped past).
// Pages still to come sit behind the current one, slightly smaller and nudged right so their edge peeks out;
// pages already passed just slide away with the scroll. translateX % is of the page width, which is what makes
// the held-back page stay put while the track scrolls underneath it.
const DECK_SCALE_STEP = 0.08
const DECK_PEEK = 0.92
function deckStyle(offset: number): CSSProperties {
  if (offset <= 0) return { transform: 'scale(1)', zIndex: 1 }
  const behind = Math.min(offset, 1)
  return {
    transform: `translateX(${(-offset * DECK_PEEK * 100).toFixed(2)}%) scale(${(1 - DECK_SCALE_STEP * behind).toFixed(3)})`,
    opacity: offset > 1 ? 0 : 1,
    zIndex: 0,
  }
}

// Swipeable pages. The browser's own scroll-snap does the swiping (no gesture library); this only
// keeps track of which page is showing and offers arrows, dots and arrow keys for people who
// can't, or don't want to, swipe.
const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
// The server snapshot is false, so server-rendered markup and the first client render agree.
function getReduceMotion() {
  return window.matchMedia?.(REDUCE_MOTION_QUERY).matches ?? false
}
function subscribeReduceMotion(onChange: () => void) {
  const query = window.matchMedia?.(REDUCE_MOTION_QUERY)
  query?.addEventListener?.('change', onChange)
  return () => query?.removeEventListener?.('change', onChange)
}

export function CouponBook({ slides, label, deck = false, frame = false }: CouponBookProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  // Fractional page position while swiping (1.5 = half-way from page 2 to 3); the deck effect reads it.
  const [position, setPosition] = useState(0)
  // While a button-driven slide is under way, the scroll position is mid-way between pages; trusting it
  // would pull the counter back and make a quick second tap count from the wrong page.
  const reduceMotion = useSyncExternalStore(subscribeReduceMotion, getReduceMotion, () => false)
  const ignoreScrollUntil = useRef(0)
  const last = slides.length - 1

  const goTo = (target: number) => {
    const track = trackRef.current
    if (!track) return
    const page = Math.min(Math.max(target, 0), last)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ignoreScrollUntil.current = Date.now() + 600
    track.scrollTo({ left: page * track.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' })
    setIndex(page)
  }

  const handleScroll = () => {
    const track = trackRef.current
    if (!track || !track.clientWidth) return
    setPosition(track.scrollLeft / track.clientWidth)
    if (Date.now() < ignoreScrollUntil.current) return
    setIndex(Math.min(Math.max(Math.round(track.scrollLeft / track.clientWidth), 0), last))
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') goTo(index + 1)
    else if (e.key === 'ArrowLeft') goTo(index - 1)
  }

  const showPager = slides.length > 1

  return (
    <section aria-label={label} tabIndex={0} onKeyDown={handleKeyDown} className={`relative outline-none focus-visible:ring-2 focus-visible:ring-[#1A1A2E]/40 ${frame ? 'h-full' : 'rounded-xl'}`}>
      <div
        ref={trackRef}
        data-testid="coupon-book-track"
        onScroll={handleScroll}
        className={`flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${frame ? 'h-full' : ''}`}
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="page"
            aria-label={`${i + 1} of ${slides.length}`}
            className={`flex w-full shrink-0 snap-center justify-center ${frame ? '' : 'px-4 pt-5 pb-10'}`}
            style={frame ? { padding: FRAME_INSET } : undefined}
          >
            <div className={`flex w-full justify-center ${frame ? 'h-full' : ''}`} style={deck && !reduceMotion ? deckStyle(i - position) : undefined}>
              {slide}
            </div>
          </div>
        ))}
      </div>

      {showPager && (
        <div className={frame ? 'absolute inset-x-0 bottom-3 flex items-center justify-center gap-3' : '-mt-4 flex items-center justify-center gap-3'}>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            aria-label="Previous coupon"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1A1A2E] text-lg text-white disabled:opacity-25"
          >
            ‹
          </button>
          <div className="min-w-[70px] text-center">
            <div aria-live="polite" className="text-[13px] font-bold text-[#1A1A2E]">
              {`${index + 1} of ${slides.length}`}
            </div>
            <div className="mt-1.5 flex justify-center gap-1.5">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Go to coupon ${i + 1}`}
                  aria-current={i === index}
                  className={`h-2 w-2 rounded-full ${i === index ? 'bg-[#1A1A2E]' : 'bg-[#1A1A2E]/25'}`}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={index === last}
            aria-label="Next coupon"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1A1A2E] text-lg text-white disabled:opacity-25"
          >
            ›
          </button>
        </div>
      )}
    </section>
  )
}
