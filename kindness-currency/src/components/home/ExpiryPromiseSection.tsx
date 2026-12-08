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
    <section aria-labelledby="home-expiry-heading" className="bg-[#FFF8F0] px-5.5 py-9">
      <h2 id="home-expiry-heading" className="text-center text-[26px] leading-tight font-bold text-balance text-[#1A1A2E] italic" style={serif}>
        {ctaCopy.homeExpiryHeading}
      </h2>
      <p className="mx-auto mt-1.5 max-w-[320px] text-center text-[13.5px] leading-snug text-balance text-[#2C2C2C] opacity-80">
        {ctaCopy.homeExpirySubheading}
      </p>

      <ol className="mx-auto mt-6 flex max-w-[360px] flex-col gap-3">
        {ctaCopy.homeExpirySteps.map((step, i) => (
          <li key={step.title} className="flex items-start gap-3 rounded-[18px] border border-[#1A1A2E]/8 bg-white p-4">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C2185B] text-[13px] font-bold text-white"
            >
              {i + 1}
            </span>
            <div className="text-[13.5px] leading-snug text-[#2C2C2C]">
              <b className="text-[15px] text-[#1A1A2E]">{step.title}</b>
              <p className="mt-1 opacity-85">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mx-auto mt-4 max-w-[340px] text-center text-[11.5px] leading-relaxed text-[#2C2C2C] opacity-70">
        {ctaCopy.homeExpiryFinePrint}
      </p>

      <div className="mx-auto mt-5 max-w-[360px]">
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
