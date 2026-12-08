import { describe, it, expect, vi, beforeEach } from 'vitest'

const sendEmail = vi.fn()
vi.mock('resend', () => ({ Resend: class { emails = { send: sendEmail } } }))

import { createResendReminderEmailSender } from '../reminderEmailSender'

const params = { to: 'sam@example.com', recipientName: 'Sam', senderName: 'Jordan', giftUrl: 'https://kindnesscurrency.tech/give/abc' }

describe('createResendReminderEmailSender', () => {
  beforeEach(() => {
    sendEmail.mockReset().mockResolvedValue({ error: null })
  })

  it('sends the cadence reminder with branded HTML, a plain-text twin and the gift link', async () => {
    const result = await createResendReminderEmailSender('re_key', 'Kindness Currency <hello@kindnesscurrency.tech>').send(params)

    expect(result).toEqual({ success: true })
    const sent = sendEmail.mock.calls[0][0]
    expect(sent).toMatchObject({ from: 'Kindness Currency <hello@kindnesscurrency.tech>', to: 'sam@example.com' })
    expect(sent.subject).toContain('still waiting')
    expect(sent.html).toContain('href="https://kindnesscurrency.tech/give/abc"')
    expect(sent.text).toContain('https://kindnesscurrency.tech/give/abc')
  })

  it('sends the banked reminder with its own wording', async () => {
    await createResendReminderEmailSender('re_key', 'a@b.c').sendBanked(params)

    expect(sendEmail.mock.calls[0][0].subject).toContain('ready when you are')
  })

  it('reports a failure when Resend returns an error, so the job retries it next run', async () => {
    sendEmail.mockResolvedValue({ error: { message: 'rate limited' } })

    expect(await createResendReminderEmailSender('re_key', 'a@b.c').send(params)).toEqual({ success: false })
  })
})
