import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import HomePage from '../page'
import type { TemplateWithCoupons } from '@/lib/templateRepository'

vi.mock('@/lib/supabase/service', () => ({ createServiceClient: vi.fn().mockReturnValue({}) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({ auth: { getUser: () => Promise.resolve({ data: { user: null } }) } }),
}))

const { getActiveTemplatesWithCoupons } = vi.hoisted(() => ({ getActiveTemplatesWithCoupons: vi.fn() }))
vi.mock('@/lib/templateRepository', () => ({
  createTemplateRepository: vi.fn().mockReturnValue({ getActiveTemplatesWithCoupons }),
}))
vi.mock('@/lib/campaignBannerRepository', () => ({
  createCampaignBannerRepository: vi.fn().mockReturnValue({ getActiveBanner: vi.fn().mockResolvedValue(null) }),
}))

vi.mock('@/components/shared/SiteHeader', () => ({ SiteHeader: () => <div /> }))
vi.mock('@/components/shared/PromoBanner', () => ({ PromoBanner: () => <div /> }))
vi.mock('@/components/shared/CampaignBanner', () => ({ CampaignBanner: () => <div /> }))
vi.mock('@/components/shared/HeroTintWash', () => ({
  HeroTintWash: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/home/HowItWorksDemo', () => ({ HowItWorksDemo: () => <div /> }))

const template = (slug: string, name: string, title: string, overrides: Partial<TemplateWithCoupons> = {}): TemplateWithCoupons => ({
  id: `id-${slug}`,
  slug,
  name,
  theme: 'Promise',
  color_mood: null,
  decorative_element: 'Flower',
  emotional_tone: null,
  is_age_restricted: false,
  is_active: true,
  is_single_use: false,
  sort_order: 1,
  template_coupons: [{ id: `c-${slug}`, template_id: `id-${slug}`, sort_order: 1, service_title: title, micro_copy: '', fine_print: '' }],
  ...overrides,
})

async function renderHome() {
  getActiveTemplatesWithCoupons.mockResolvedValue([
    template('mothers_day', "Mom's Promise Tokens", 'Home-Cooked Meal'),
    template('valentines', "Valentine's Love Passes", 'Love Letter'),
    template('lovers', "Lover's Intimate Promises", 'Private Coupon', { is_age_restricted: true }),
  ])
  render(await HomePage())
}

describe('home page moving coupons', () => {
  it('takes a click on a coupon to that coupon\'s template', async () => {
    await renderHome()

    const link = screen.getByRole('link', { name: "Mom's Promise Tokens" })
    expect(link).toHaveAttribute('href', '/create?template=mothers_day')
    expect(screen.getByRole('link', { name: "Valentine's Love Passes" })).toHaveAttribute('href', '/create?template=valentines')
  })

  it('does not link to an age-restricted template, since it is not shown there', async () => {
    await renderHome()

    expect(screen.queryByRole('link', { name: "Lover's Intimate Promises" })).not.toBeInTheDocument()
    expect(document.querySelector('a[href="/create?template=lovers"]')).toBeNull()
  })

  it('keeps the copy that makes the loop seamless out of the tab order and away from screen readers', async () => {
    await renderHome()

    const all = document.querySelectorAll('a[href="/create?template=mothers_day"]')
    expect(all).toHaveLength(2)
    expect(within(document.body).getAllByRole('link', { name: "Mom's Promise Tokens" })).toHaveLength(1)
    const duplicate = [...all].find((a) => a.getAttribute('tabindex') === '-1')
    expect(duplicate).toBeDefined()
  })
})

