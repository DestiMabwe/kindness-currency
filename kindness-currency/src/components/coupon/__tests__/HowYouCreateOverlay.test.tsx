import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HowYouCreateOverlay } from '../HowYouCreateOverlay'
import { ctaCopy } from '@/constants/ctaCopy'
import type { TemplateWithCoupons } from '@/lib/templateRepository'

const template = (overrides: Partial<TemplateWithCoupons> = {}): TemplateWithCoupons => ({
  id: 't1',
  slug: 'mothers_day',
  name: "Mom's Promise Tokens",
  theme: 'Promise',
  color_mood: null,
  decorative_element: 'Flower',
  emotional_tone: null,
  is_age_restricted: false,
  is_active: true,
  is_single_use: false,
  sort_order: 1,
  template_coupons: [
    { id: 'c1', template_id: 't1', sort_order: 1, service_title: 'One Home-Cooked Meal', micro_copy: '', fine_print: '' },
    { id: 'c2', template_id: 't1', sort_order: 2, service_title: 'One Free Pass', micro_copy: '', fine_print: '' },
  ],
  ...overrides,
})

describe('HowYouCreateOverlay', () => {
  it('opens on Personalize, showing static snapshots of the real "Who\'s it for?" form and coupon editor', () => {
    render(<HowYouCreateOverlay template={template()} onClose={vi.fn()} />)

    expect(screen.getByText(ctaCopy.howYouCreateStepPersonalize)).toBeInTheDocument()
    expect(screen.getByText(ctaCopy.howYouCreateDetailsStepLabel)).toBeInTheDocument()
    expect(screen.getByText(ctaCopy.howYouCreateEditStepLabel)).toBeInTheDocument()
    expect(screen.getByText('e.g. Alex')).toBeInTheDocument()
    expect(screen.getByText('e.g. Mom')).toBeInTheDocument()
    expect(screen.getByText('One Home-Cooked Meal')).toBeInTheDocument()
    expect(screen.queryByText('One Free Pass')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: ctaCopy.howYouCreateBack })).not.toBeInTheDocument()
  })

  it('advances to Preview, showing the template\'s sample coupons', async () => {
    render(<HowYouCreateOverlay template={template()} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext }))

    expect(screen.getByText(ctaCopy.howYouCreateStepPreview)).toBeInTheDocument()
    expect(screen.getByText('One Home-Cooked Meal')).toBeInTheDocument()
    expect(screen.getByText('One Free Pass')).toBeInTheDocument()
  })

  it("advances from Preview into a single Send screen — the recipient-view coupon list, with the template's own preview message unsealing over it from a placeholder sender", async () => {
    render(<HowYouCreateOverlay template={template()} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext })) // -> preview
    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext })) // -> send

    expect(screen.getByText(ctaCopy.howYouCreateRecipientBanner)).toBeInTheDocument()
    expect(screen.getByText('One Home-Cooked Meal')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: ctaCopy.recipientRedeemButton }).length).toBeGreaterThan(0)

    expect(await screen.findByRole('dialog', { name: 'A gift from Your Name' }, { timeout: 2500 })).toBeInTheDocument()
    expect(
      screen.getByText('For everything you do without ever being asked: a few ways I want to take care of you now.', { exact: false })
    ).toBeInTheDocument()
  })

  it('closes the message back to the coupon list, then closes on Done, never exposing a route into the real builder', async () => {
    const onClose = vi.fn()
    render(<HowYouCreateOverlay template={template()} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext })) // -> preview
    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext })) // -> send

    await userEvent.click(await screen.findByRole('button', { name: ctaCopy.giftMessageClose }, { timeout: 2500 }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateDone }))

    expect(onClose).toHaveBeenCalledOnce()
  })

  it('closes immediately from the close button on Personalize or Preview', async () => {
    const onClose = vi.fn()
    render(<HowYouCreateOverlay template={template()} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Close preview' }))

    expect(onClose).toHaveBeenCalledOnce()
  })

  describe('sample coupon book', () => {
    const bigSet = (overrides: Partial<TemplateWithCoupons> = {}) =>
      template({
        template_coupons: Array.from({ length: 8 }, (_, i) => ({
          id: `c${i + 1}`,
          template_id: 't1',
          sort_order: i + 1,
          service_title: `Coupon title ${i + 1}`,
          micro_copy: '',
          fine_print: '',
        })),
        ...overrides,
      })

    it('shows 3 sample coupons as a swipeable book, then a closing card saying how many more come in the set', async () => {
      render(<HowYouCreateOverlay template={bigSet()} onClose={vi.fn()} />)
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext })) // -> preview

      expect(screen.getByRole('region', { name: 'Sample coupons' })).toBeInTheDocument()
      expect(screen.getByText('1 of 4')).toBeInTheDocument()
      expect(screen.getByText('Coupon title 3')).toBeInTheDocument()
      expect(screen.queryByText('Coupon title 4')).not.toBeInTheDocument()
      expect(screen.getByText(ctaCopy.howYouCreateMoreInside(5))).toBeInTheDocument()
    })

    it('has no closing card when the set is no bigger than the sample', async () => {
      render(<HowYouCreateOverlay template={template()} onClose={vi.fn()} />)
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext }))

      expect(screen.queryByText(/more inside/)).not.toBeInTheDocument()
    })

    it('shows the same book on the Send screen, with redeem buttons', async () => {
      render(<HowYouCreateOverlay template={bigSet()} onClose={vi.fn()} />)
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext }))
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext }))

      expect(screen.getByRole('region', { name: 'Sample coupons' })).toBeInTheDocument()
      expect(screen.getByText(ctaCopy.howYouCreateMoreInside(5))).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: ctaCopy.recipientRedeemButton }).length).toBe(3)
    })

    it('keeps the plain vertical stack, with no book and no closing card, for an age-restricted template', async () => {
      render(<HowYouCreateOverlay template={bigSet({ is_age_restricted: true })} onClose={vi.fn()} />)
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.howYouCreateNext }))

      expect(screen.queryByRole('region', { name: 'Sample coupons' })).not.toBeInTheDocument()
      expect(screen.getByText('Coupon title 3')).toBeInTheDocument()
      expect(screen.queryByText(/more inside/)).not.toBeInTheDocument()
    })
  })
})
