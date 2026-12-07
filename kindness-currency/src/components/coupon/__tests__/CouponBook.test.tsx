import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CouponBook } from '../CouponBook'

const scrollTo = vi.fn()

// jsdom has no layout, so give the track a width and move it the way a swipe would.
function swipeTo(track: HTMLElement, page: number, width = 300) {
  Object.defineProperty(track, 'clientWidth', { configurable: true, value: width })
  track.scrollLeft = page * width
  fireEvent.scroll(track)
}

function renderBook(count = 3, deck = false) {
  const slides = Array.from({ length: count }, (_, i) => <div key={i}>Coupon {i + 1}</div>)
  render(<CouponBook slides={slides} label="Your coupons" deck={deck} />)
  return screen.getByTestId('coupon-book-track')
}

describe('CouponBook', () => {
  beforeEach(() => {
    scrollTo.mockReset()
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
  })

  it('opens on the first coupon and says where you are', () => {
    renderBook(8)
    expect(screen.getByText('1 of 8')).toBeInTheDocument()
    expect(screen.getByText('Coupon 1')).toBeInTheDocument()
  })

  it('updates the position as the person swipes', () => {
    const track = renderBook(8)
    swipeTo(track, 2)
    expect(screen.getByText('3 of 8')).toBeInTheDocument()
  })

  it('turns to the next and previous coupon with the arrow buttons', async () => {
    const track = renderBook(3)
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })

    await userEvent.click(screen.getByRole('button', { name: 'Next coupon' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'smooth' })
    expect(screen.getByText('2 of 3')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Previous coupon' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' })
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
  })

  it('counts quick repeated taps on Next even while the page is still sliding', async () => {
    const track = renderBook(5)
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })
    const next = screen.getByRole('button', { name: 'Next coupon' })

    await userEvent.click(next)
    // the slide to page 2 has barely started, so the browser reports a position still near page 1
    track.scrollLeft = 40
    fireEvent.scroll(track)
    await userEvent.click(next)

    expect(screen.getByText('3 of 5')).toBeInTheDocument()
  })

  it('has no previous on the first coupon and no next on the last', () => {
    const track = renderBook(3)
    expect(screen.getByRole('button', { name: 'Previous coupon' })).toBeDisabled()
    swipeTo(track, 2)
    expect(screen.getByRole('button', { name: 'Next coupon' })).toBeDisabled()
  })

  it('jumps straight to a coupon from its dot', async () => {
    const track = renderBook(5)
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })

    await userEvent.click(screen.getByRole('button', { name: 'Go to coupon 4' }))

    expect(scrollTo).toHaveBeenLastCalledWith({ left: 900, behavior: 'smooth' })
    expect(screen.getByText('4 of 5')).toBeInTheDocument()
  })

  it('turns pages with the left and right arrow keys', async () => {
    const track = renderBook(3)
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })

    fireEvent.keyDown(screen.getByRole('region', { name: 'Your coupons' }), { key: 'ArrowRight' })
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('region', { name: 'Your coupons' }), { key: 'ArrowLeft' })
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
  })

  it('does not animate for people who asked for reduced motion', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
    const track = renderBook(3)
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })

    await userEvent.click(screen.getByRole('button', { name: 'Next coupon' }))

    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'auto' })
  })

  it('shows no pager controls for a single coupon', () => {
    renderBook(1)
    expect(screen.queryByRole('button', { name: 'Next coupon' })).not.toBeInTheDocument()
    expect(screen.queryByText('1 of 1')).not.toBeInTheDocument()
  })

  describe('stacked deck effect', () => {
    // The card a page holds, as the person sees it (the page wrapper itself never moves off the scroll track).
    const card = (n: number, total: number) => screen.getByRole('group', { name: `${n} of ${total}` }).firstElementChild as HTMLElement
    const scaleOf = (el: HTMLElement) => Number(/scale\(([\d.]+)\)/.exec(el.style.transform)?.[1] ?? 1)

    it('keeps the next coupon waiting behind the current one, slightly smaller', () => {
      renderBook(3, true)
      expect(scaleOf(card(1, 3))).toBe(1)
      expect(scaleOf(card(2, 3))).toBeLessThan(1)
    })

    it('brings the next coupon up to full size as you swipe to it', () => {
      const track = renderBook(3, true)
      const waiting = scaleOf(card(2, 3))

      Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 })
      track.scrollLeft = 150
      fireEvent.scroll(track)
      const halfway = scaleOf(card(2, 3))
      swipeTo(track, 1)

      expect(halfway).toBeGreaterThan(waiting)
      expect(halfway).toBeLessThan(1)
      expect(scaleOf(card(2, 3))).toBe(1)
    })

    it('hides coupons further back than the next one so only one peeks out', () => {
      renderBook(4, true)
      expect(card(3, 4).style.opacity).toBe('0')
      expect(card(2, 4).style.opacity).toBe('1')
    })

    it('keeps the plain slide unless the deck is asked for', () => {
      render(<CouponBook slides={[<div key="a">A</div>, <div key="b">B</div>]} label="Your coupons" />)
      expect(scaleOf(card(2, 2))).toBe(1)
      expect(card(2, 2).style.opacity).toBe('')
    })

    it('keeps the plain slide for people who asked for reduced motion', () => {
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia
      renderBook(3, true)
      expect(scaleOf(card(2, 3))).toBe(1)
    })
  })

  describe('framed book', () => {
    const renderFramed = () => {
      render(<CouponBook slides={[<div key="a">A</div>, <div key="b">B</div>, <div key="c">C</div>]} label="Sample" frame />)
    }
    const pages = () => screen.getAllByRole('group')

    it('gives every page the same inset on all four sides, so the borders are equal', () => {
      renderFramed()
      const insets = pages().map((p) => [p.style.paddingTop, p.style.paddingRight, p.style.paddingBottom, p.style.paddingLeft])
      for (const inset of insets) {
        expect(inset[0]).not.toBe('')
        expect(new Set(inset).size).toBe(1)
        expect(inset).toEqual(insets[0])
      }
    })
  })
})
