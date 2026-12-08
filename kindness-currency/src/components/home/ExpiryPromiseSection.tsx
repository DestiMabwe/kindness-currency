import Link from 'next/link'
import { ctaCopy } from '@/constants/ctaCopy'

const serif = { fontFamily: 'var(--font-playfair)' }

/**
 * Home page explainer for expiry dates, the receiver's choices and the 80/20 refund. Mirrors the
 * warm tone of the rest of the page and states plainly who the refund applies to. The page only shows
 * it while flags.expiryPledge is on, so it never promises what the product is not doing.
 */
export function ExpiryPromiseSection() {
  return (
    <section aria-labelledby="home-expiry-heading" className="bg-[#FFF8F0] px-5.5 py-8">
      <h2 id="home-expiry-heading" className="text-center text-[26px] leading-tight font-bold text-balance text-[#1A1A2E] italic" style={serif}>
        {ctaCopy.homeExpiryHeading}
      </h2>
      <p className="mx-auto mt-1.5 max-w-[320px] text-center text-[13.5px] leading-snug text-balance text-[#2C2C2C] opacity-80">
        {ctaCopy.homeExpirySubheading}
      </p>

      <ol className="mx-auto mt-6 flex max-w-[330px] flex-col">
        {ctaCopy.homeExpirySteps.map((step, i, all) => (
          <li key={step.title} className="relative flex items-start gap-3 pb-5 last:pb-0">
            {i < all.length - 1 && (
              <span aria-hidden="true" className="absolute top-7 bottom-1 left-[11.5px] w-px bg-[#C2185B]/25" />
            )}
            <span
              aria-hidden="true"
              className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C2185B] text-[12px] font-bold text-white"
            >
              {i + 1}
            </span>
            <div className="text-[13.5px] leading-snug text-[#2C2C2C]">
              <b className="block text-[14.5px] text-balance text-[#1A1A2E]">{step.title}</b>
              <p className="mt-0.5 opacity-85">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mx-auto mt-6 max-w-[330px] text-center text-[12px] leading-relaxed text-pretty text-[#2C2C2C] opacity-75">
        {ctaCopy.homeExpiryFinePrint}
      </p>

      <div className="mx-auto mt-5 max-w-[330px]">
        <Link
          href="/create"
          className="block rounded-2xl bg-[#1A1A2E] p-3.75 text-center font-sans text-[15.5px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2185B]"
        >
          {ctaCopy.heroCta}
        </Link>
      </div>
    </section>
  )
}
