import { describe, it, expect } from 'vitest'
import { buildCadenceReminderEmail, buildBankedReminderEmail, giftUrlFor } from '../email/reminderEmailTemplates'

const params = { recipientName: 'Sam', senderName: 'Jordan', giftUrl: 'https://kindnesscurrency.tech/give/abc-123' }

describe('giftUrlFor', () => {
  it('links to the gift page with no query string, so nothing sensitive can ride along', () => {
    expect(giftUrlFor('https://kindnesscurrency.tech', 'abc-123')).toBe('https://kindnesscurrency.tech/give/abc-123')
  })
})

describe.each([
  ['cadence reminder', buildCadenceReminderEmail],
  ['banked reminder', buildBankedReminderEmail],
])('%s email', (_label, build) => {
  it('links to the gift in both the HTML and the plain-text version', () => {
    const email = build(params)

    expect(email.html).toContain(`href="${params.giftUrl}"`)
    expect(email.text).toContain(params.giftUrl)
  })

  it('greets the recipient and names the sender', () => {
    const email = build(params)

    expect(email.html).toContain('Sam')
    expect(email.html).toContain('Jordan')
    expect(email.text).toContain('Sam')
    expect(email.text).toContain('Jordan')
  })

  it('escapes names so a sender cannot inject markup into the recipient email', () => {
    const email = build({ ...params, senderName: '<script>alert(1)</script>', recipientName: 'Sam" onmouseover="x' })

    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;script&gt;')
    expect(email.html).not.toContain('" onmouseover="x')
  })

  it('keeps the subject on one line, whatever the sender typed', () => {
    const email = build({ ...params, senderName: 'Jordan\r\nBcc: evil@example.com' })

    expect(email.subject).not.toMatch(/[\r\n]/)
  })

  it('never mentions a PIN, and uses no dashes in its copy', () => {
    const email = build(params)

    expect(`${email.subject} ${email.html} ${email.text}`).not.toMatch(/\bPIN\b/)
    expect(`${email.subject} ${email.text}`).not.toMatch(/[—–]/)
  })
})

describe('the two emails differ in what they say', () => {
  it('the cadence email is a gentle nudge, the banked one says the chosen time has come', () => {
    const cadence = buildCadenceReminderEmail(params)
    const banked = buildBankedReminderEmail(params)

    expect(cadence.subject).not.toBe(banked.subject)
    expect(banked.text).toMatch(/saved|picked|chose/i)
    expect(cadence.text).toMatch(/waiting/i)
  })
})
