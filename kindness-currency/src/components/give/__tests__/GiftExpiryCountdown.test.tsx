import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GiftExpiryCountdown } from '../GiftExpiryCountdown'
import { ctaCopy } from '@/constants/ctaCopy'

const NOW = new Date('2026-01-10T10:00:00Z')

describe('GiftExpiryCountdown', () => {
  it('shows nothing for a gift with no expiry date', () => {
    const { container } = render(<GiftExpiryCountdown expiryDate={null} now={NOW} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows when the gift is kept until, with the days left, in warm words', () => {
    render(<GiftExpiryCountdown expiryDate="2026-01-12" now={NOW} />)

    expect(screen.getByText('Kept before 12 Jan')).toBeInTheDocument()
    expect(screen.getByText('3 days to enjoy it')).toBeInTheDocument()
  })

  it('says so on the last day instead of counting down to zero', () => {
    render(<GiftExpiryCountdown expiryDate="2026-01-12" now={new Date('2026-01-12T08:00:00Z')} />)

    expect(screen.getByText(ctaCopy.giveCountdownLastDay)).toBeInTheDocument()
  })

  it('never uses punitive wording', () => {
    const { container } = render(<GiftExpiryCountdown expiryDate="2026-01-12" now={NOW} />)

    expect(container.textContent).not.toMatch(/penalt|fine|charge|lose|forfeit|punish/i)
  })

  it('shows the plain passed-date message once expired', () => {
    render(<GiftExpiryCountdown expiryDate="2026-01-12" now={new Date('2026-01-13T00:00:00Z')} />)

    expect(screen.getByText('This gift passed its expiry date on 12 Jan')).toBeInTheDocument()
  })
})
