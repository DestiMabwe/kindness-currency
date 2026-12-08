import { Resend } from 'resend'
import { buildBankedReminderEmail, buildCadenceReminderEmail, type ReminderEmailContent } from './reminderEmailTemplates'

export type ReminderEmailParams = { to: string; recipientName: string; senderName: string; giftUrl: string }
export type ReminderEmailSender = {
  send(params: ReminderEmailParams): Promise<{ success: boolean }>
  sendBanked(params: ReminderEmailParams): Promise<{ success: boolean }>
}

/** Thin adapter over Resend — kept separate from reminderJob so the orchestration logic never touches the SDK directly.
 * What each email says lives in reminderEmailTemplates. */
export function createResendReminderEmailSender(apiKey: string, fromEmail: string): ReminderEmailSender {
  const resend = new Resend(apiKey)

  const deliver = async (to: string, content: ReminderEmailContent) => {
    const { error } = await resend.emails.send({ from: fromEmail, to, subject: content.subject, html: content.html, text: content.text })
    return { success: !error }
  }

  return {
    send: ({ to, ...input }) => deliver(to, buildCadenceReminderEmail(input)),
    sendBanked: ({ to, ...input }) => deliver(to, buildBankedReminderEmail(input)),
  }
}
