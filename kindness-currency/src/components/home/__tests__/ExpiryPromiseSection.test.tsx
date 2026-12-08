import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ExpiryPromiseSection } from '../ExpiryPromiseSection'
import { ctaCopy } from '@/constants/ctaCopy'

describe('ExpiryPromiseSection', () => {
  const renderSection = () => render(<ExpiryPromiseSection />)

  it('has its own heading', () => {
    renderSection()

    expect(screen.getByRole('heading', { name: ctaCopy.homeExpiryHeading })).toBeInTheDocument()
  })

  it('is short enough to take in at a glance', () => {
    const { container } = renderSection()

    const words = (container.textContent ?? '').trim().split(/\s+/).length
    expect(words).toBeLessThanOrEqual(75)
  })

  it('explains the feature in three steps: how they receive it, the countdown, and the refund', () => {
    renderSection()

    const steps = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('now')
    expect(steps[0]).toHaveTextContent('later')
    expect(steps[0]).toHaveTextContent('aside')
    expect(steps[1]).toHaveTextContent('Kept before')
    expect(steps[2]).toHaveTextContent('80%')
    expect(steps[2]).toHaveTextContent('unused')
  })

  it('says plainly that the person receiving the gift is never charged', () => {
    renderSection()

    expect(screen.getAllByText(/never charged/i).length).toBeGreaterThan(0)
  })

  it('states who the refund applies to, so nobody expects one that will not come', () => {
    renderSection()

    const note = screen.getByText(ctaCopy.homeExpiryFinePrint)
    expect(note.textContent).toMatch(/expiry date/)
    expect(note.textContent).toMatch(/sets aside/)
    expect(note.textContent).toMatch(/before this launched/)
  })

  it('stays warm: no punitive wording, no dashes, no "free" promise', () => {
    const { container } = renderSection()

    expect(container.textContent).not.toMatch(/penalt|fine\b|forfeit|punish|lose your/i)
    expect(container.textContent).not.toMatch(/[—–]/)
    expect(container.textContent).not.toMatch(/100% free/i)
  })

  it('invites the visitor to browse coupons with the approved button copy', () => {
    renderSection()

    expect(screen.getByRole('link', { name: ctaCopy.heroCta })).toHaveAttribute('href', '/create')
  })
})
