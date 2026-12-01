'use client'

import { useEffect, useRef } from 'react'

// Cloudflare Turnstile, the "verify you are human" check Supabase Auth validates server-side
// (Authentication > Attack Protection > CAPTCHA). Tokens are single use, so the parent bumps
// `resetKey` after every send to get a fresh one.
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      appearance: 'interaction-only'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    }
  ) => string
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptPromise) {
    scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SCRIPT_SRC
      script.async = true
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')))
      script.onerror = () => {
        scriptPromise = null
        reject(new Error('turnstile failed to load'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

type TurnstileWidgetProps = {
  siteKey: string
  /** Called with a fresh token, or null once it expires or the check errors. */
  onToken: (token: string | null) => void
  /** Change this value to discard the current token and run the check again. */
  resetKey: number
}

export function TurnstileWidget({ siteKey, onToken, resetKey }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  useEffect(() => {
    onTokenRef.current = onToken
  })

  useEffect(() => {
    let cancelled = false
    const container = containerRef.current
    if (!container) return
    loadTurnstile()
      .then(api => {
        if (cancelled) return
        widgetIdRef.current = api.render(container, {
          sitekey: siteKey,
          // Stays invisible unless Cloudflare decides this visitor needs to prove something.
          appearance: 'interaction-only',
          callback: token => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        })
      })
      .catch(() => onTokenRef.current(null))
    return () => {
      cancelled = true
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current)
      widgetIdRef.current = null
    }
  }, [siteKey])

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current)
  }, [resetKey])

  return <div ref={containerRef} className="flex justify-center empty:hidden" />
}
