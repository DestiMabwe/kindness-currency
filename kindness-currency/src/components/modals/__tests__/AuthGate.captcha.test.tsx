import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthGate } from '../AuthGate'

// Must run before AuthGate is imported: the site key is read once at module load.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'test-site-key'
})

vi.mock('@/lib/flags', () => ({ flags: { googleSignIn: false } }))

const signInWithOtp = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithOtp, signInWithOAuth: vi.fn(), verifyOtp: vi.fn() } }),
}))

vi.mock('@/app/auth/actions', () => ({
  devInstantLoginAction: vi.fn(),
  checkAuthRateLimitAction: vi.fn().mockResolvedValue({ allowed: true }),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }))

// Stand-in for Cloudflare's widget: a button that "passes" the check with a numbered token,
// and shows how many times the parent asked for a fresh one.
let issued = 0
vi.mock('@/components/shared/TurnstileWidget', () => ({
  TurnstileWidget: ({ onToken, resetKey }: { onToken: (token: string | null) => void; resetKey: number }) => (
    <button type="button" data-reset-key={resetKey} onClick={() => onToken(`captcha-token-${++issued}`)}>
      pass human check
    </button>
  ),
}))

describe('AuthGate human check', () => {
  beforeEach(() => {
    signInWithOtp.mockReset().mockResolvedValue({ error: null })
    window.localStorage.clear()
    issued = 0
  })

  it('does not send a code until the human check has passed', async () => {
    render(<AuthGate />)
    await userEvent.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Email me a magic link' }))

    expect(signInWithOtp).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/confirming you are human/i)
  })

  it('sends the captcha token to Supabase with the code request', async () => {
    render(<AuthGate />)
    await userEvent.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'pass human check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Email me a magic link' }))

    expect(signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'alex@example.com',
        options: expect.objectContaining({ captchaToken: 'captcha-token-1' }),
      })
    )
  })

  it('asks for a fresh token after each send, since tokens are single use', async () => {
    render(<AuthGate />)
    await userEvent.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'pass human check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Email me a magic link' }))

    // The widget survives onto the code step and has been told to run again.
    const widget = await screen.findByRole('button', { name: 'pass human check' })
    expect(widget).toHaveAttribute('data-reset-key', '1')
    expect(signInWithOtp).toHaveBeenCalledTimes(1)
  })
})
