import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GiftReadyScreen } from '../GiftReadyScreen'
import { ctaCopy } from '@/constants/ctaCopy'

describe('GiftReadyScreen', () => {
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    vi.spyOn(window, 'open').mockImplementation(() => null)
  })

  it('displays the shareable link', () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)
    expect(screen.getByText('https://kindnesscurrency.app/give/abc123')).toBeInTheDocument()
  })

  it('shows no PIN and tells the sender the recipient will give them one to confirm', () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)
    expect(screen.queryByText(/Their 4-digit PIN/)).not.toBeInTheDocument()
    expect(screen.getByText("Share the link via WhatsApp. When they're ready to redeem, they'll give you a PIN to confirm.")).toBeInTheDocument()
  })

  it('copies the link with the personalized message (not the PIN) to the clipboard', async () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    await userEvent.click(screen.getByRole('button', { name: 'Copy Link' }))

    const copiedText = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(copiedText).toContain('https://kindnesscurrency.app/give/abc123')
    expect(copiedText).toContain('Ally')
    expect(copiedText).toContain('Alex')
    expect(copiedText).not.toMatch(/PIN/)
  })

  it('shares the link with a personalized message via WhatsApp, never the PIN', async () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    await userEvent.click(screen.getByRole('button', { name: /Share via WhatsApp/ }))

    const calledUrl = (window.open as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    const sharedText = decodeURIComponent(calledUrl.replace('https://wa.me/?text=', ''))
    expect(sharedText).toContain('https://kindnesscurrency.app/give/abc123')
    expect(sharedText).toContain('Ally')
    expect(sharedText).toContain('Alex')
    expect(sharedText).not.toContain('4821')
    expect(window.open).toHaveBeenCalledWith(expect.any(String), '_blank', 'noopener,noreferrer')
  })

  it('shares the link with the same personalized message via the native share sheet, never the PIN', async () => {
    const shareSpy = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { share: shareSpy })

    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    await userEvent.click(screen.getByRole('button', { name: 'Share…' }))

    expect(shareSpy).toHaveBeenCalledOnce()
    const sharedText = shareSpy.mock.calls[0][0].text as string
    expect(sharedText).toContain('https://kindnesscurrency.app/give/abc123')
    expect(sharedText).toContain('Ally')
    expect(sharedText).toContain('Alex')
    expect(sharedText).not.toContain('4821')
  })

  it('offers a way back to start a new coupon set', async () => {
    const onStartOver = vi.fn()
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={onStartOver}
      />)

    await userEvent.click(screen.getByRole('button', { name: /Start a new coupon set/ }))

    expect(onStartOver).toHaveBeenCalledOnce()
  })

  it('shows the "spot another template" phrasing rather than "spot a typo"', () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    expect(screen.getByText(/Spot another template\?/)).toBeInTheDocument()
  })

  it('links the logo home', () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    expect(screen.getByRole('link', { name: 'Kindness Currency home' })).toHaveAttribute('href', '/')
  })

  it('shows an exit link back home', () => {
    render(
      <GiftReadyScreen
        shareLink="https://kindnesscurrency.app/give/abc123"
        senderName="Alex"
        recipientName="Ally"
        onStartOver={vi.fn()}
      />)

    expect(screen.getByRole('link', { name: 'Exit' })).toHaveAttribute('href', '/')
  })

  describe('what happens next', () => {
    const renderScreen = () =>
      render(
        <GiftReadyScreen
          shareLink="https://kindnesscurrency.app/give/abc123"
          senderName="Alex"
          recipientName="Ally"
          onStartOver={vi.fn()}
        />
      )

    it('explains the redemption in three steps, in the order they happen', () => {
      renderScreen()

      expect(screen.getByRole('heading', { name: ctaCopy.giftReadyNextHeading })).toBeInTheDocument()
      const steps = screen.getAllByRole('listitem')
      expect(steps).toHaveLength(3)
      expect(steps[0]).toHaveTextContent('Send the link')
      expect(steps[1]).toHaveTextContent('They redeem when ready')
      expect(steps[2]).toHaveTextContent('You enter their PIN')
    })

    it('gives the sender the exact buttons to point the recipient to, and where they enter the PIN themselves', () => {
      renderScreen()
      const steps = screen.getAllByRole('listitem')

      expect(steps[1]).toHaveTextContent(ctaCopy.recipientRedeemButton)
      expect(steps[1]).toHaveTextContent(ctaCopy.generatePinButton)
      expect(steps[1]).toHaveTextContent('5 minutes')
      expect(steps[2]).toHaveTextContent(ctaCopy.navProfile)
      expect(steps[2]).toHaveTextContent(ctaCopy.giftTrackingEnterPin)
    })

    it('uses the name of the person receiving the gift, so the sender can say it to them directly', () => {
      renderScreen()

      expect(screen.getAllByText(/Ally/).length).toBeGreaterThanOrEqual(3)
    })

    it('shows the explanation right under the share buttons', () => {
      renderScreen()

      const whatsApp = screen.getByRole('button', { name: /Share via WhatsApp/ })
      const heading = screen.getByRole('heading', { name: ctaCopy.giftReadyNextHeading })
      expect(whatsApp.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('keeps the animated demo away from screen readers and never shows a real PIN in it', () => {
      renderScreen()

      const demo = screen.getByTestId('gift-next-demo')
      expect(demo).toHaveAttribute('aria-hidden', 'true')
      expect(demo.textContent).not.toMatch(/\d{4}/)
    })
  })
})
