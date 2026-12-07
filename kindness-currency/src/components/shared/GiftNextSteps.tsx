import { ctaCopy } from '@/constants/ctaCopy'

const serif = { fontFamily: 'var(--font-playfair)' }

function Scene({ n, label, children, center = false }: { n: number; label: string; children: React.ReactNode; center?: boolean }) {
  return (
    <div data-scene={n} className={`kc-next-scene flex flex-col justify-center gap-3 p-4 ${center ? 'items-center text-center' : ''}`}>
      <div className="text-[10px] font-bold tracking-widest text-[#C2185B]">{label}</div>
      {children}
    </div>
  )
}

/**
 * The "what happens next" explainer under the share buttons: a looping phone demo plus three numbered
 * steps, written so the sender can teach the recipient how redemption works. The demo is decorative
 * (its dots are placeholders, never a real PIN); the list carries the same information for screen
 * readers and for people who prefer reduced motion.
 */
export function GiftNextSteps({ recipientName }: { recipientName: string }) {
  const steps = ctaCopy.giftReadyNextSteps(recipientName)

  return (
    <section className="bg-[#0a1f44] px-5.5 py-8 text-white">
      <h2 className="text-center text-[24px] leading-tight font-bold italic" style={serif}>
        {ctaCopy.giftReadyNextHeading}
      </h2>
      <p className="mx-auto mt-1.5 max-w-[300px] text-center text-[13.5px] leading-snug text-balance text-white/75">
        {ctaCopy.giftReadyNextSubheading(recipientName)}
      </p>

      <div
        data-testid="gift-next-demo"
        aria-hidden="true"
        className="relative mx-auto mt-6 h-[380px] w-[220px] rounded-[34px] border-[6px] border-[#1A1A2E] bg-[#FFF8F0] text-[#1A1A2E] shadow-2xl ring-1 ring-white/20"
      >
        <div className="absolute top-2 left-1/2 z-10 h-1.5 w-14 -translate-x-1/2 rounded-full bg-[#1A1A2E]/80" />
        <div className="relative h-full w-full overflow-hidden rounded-[26px]">
          <Scene n={1} label="YOU SEND IT">
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[#25D366] p-2.5 text-[11.5px] text-white">
              I made you something ♥
            </div>
            <div className="ml-auto max-w-[85%] rounded-xl bg-white p-2.5 text-[11px] shadow-sm">
              <div className="font-bold">A gift, just for you</div>
              <div className="opacity-60">…/give/your-gift</div>
            </div>
          </Scene>
          <Scene n={2} label="THEIR PHONE" center>
            <div className="kc-demo-pulse rounded-xl bg-[#1A1A2E] px-4 py-2.5 text-[12px] font-bold text-white">Redeem This ♥</div>
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="flex h-8 w-7 items-center justify-center rounded-md bg-white text-[18px] font-bold shadow-sm">
                  •
                </span>
              ))}
            </div>
            <div className="text-[11px] opacity-70">Their PIN works for 5 minutes</div>
          </Scene>
          <Scene n={3} label="YOU ENTER IT" center>
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="h-3 w-3 rounded-full bg-[#1A1A2E]" />
              ))}
            </div>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-10 w-10 text-[#C2185B]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            <div className="text-[18px] font-bold italic" style={serif}>
              Redeemed. Now go deliver!
            </div>
          </Scene>
        </div>
      </div>

      <ol className="mx-auto mt-7 flex max-w-[340px] flex-col">
        {steps.map((step, i) => (
          <li key={step.title} className="relative flex items-start gap-3 pb-6 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden="true" className="absolute top-7 bottom-0 left-3 w-px bg-white/25" />}
            <span
              aria-hidden="true"
              className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-bold text-[#0a1f44]"
            >
              {i + 1}
            </span>
            <div className="text-[13.5px] leading-snug">
              <b className="text-[14.5px]">{step.title}</b>
              <p className="mt-1 text-white/80">{step.body}</p>
              {step.say && <p className="mt-2 rounded-lg bg-white/10 px-3 py-2 text-[12.5px] text-white italic">{step.say}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
