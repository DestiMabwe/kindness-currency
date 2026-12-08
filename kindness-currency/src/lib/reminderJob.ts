import type { DueReminder, DueBankedReminder } from './reminderRepository'

export type ReminderJobDeps = {
  reminderRepository: {
    findDueReminders(now: Date): Promise<DueReminder[]>
    markReminderSent(id: string, sentAt: string): Promise<void>
    findDueBankedReminders(now: Date): Promise<DueBankedReminder[]>
    markBankedReminderSent(id: string, sentAt: string): Promise<void>
  }
  emailSender: {
    send(params: { to: string; recipientName: string; senderName: string; giftUrl: string }): Promise<{ success: boolean }>
    /** The one-off "your banked gift is ready" email, sent at the slot the recipient chose. */
    sendBanked(params: { to: string; recipientName: string; senderName: string; giftUrl: string }): Promise<{ success: boolean }>
  }
  /** The link to put in an email for this gift: /give/[id], no query parameters. */
  giftUrl(setId: string): string
}

/** The cron runs hourly (banked slots are hour-precise), but cadence reminders keep their original once-a-day send time. */
export const CADENCE_REMINDER_HOUR_UTC = 13

export type ReminderJobResult = { sent: number; failed: number }

/**
 * Sends one email per due reminder and stamps reminder_last_sent_at only on
 * a successful send, so a failed send gets retried next run instead of
 * silently going quiet. One failure never aborts the rest of the batch.
 */
export async function runReminderJob(deps: ReminderJobDeps, now: Date): Promise<ReminderJobResult> {
  const due = now.getUTCHours() === CADENCE_REMINDER_HOUR_UTC ? await deps.reminderRepository.findDueReminders(now) : []

  let sent = 0
  let failed = 0
  for (const reminder of due) {
    const result = await deps.emailSender.send({
      to: reminder.recipientEmail,
      recipientName: reminder.recipientName,
      senderName: reminder.senderName,
      giftUrl: deps.giftUrl(reminder.setId),
    })

    if (result.success) {
      await deps.reminderRepository.markReminderSent(reminder.setId, now.toISOString())
      sent++
    } else {
      failed++
    }
  }

  // Banked gifts: one email at the slot the recipient chose. Same rule as above — only stamp on success.
  for (const reminder of await deps.reminderRepository.findDueBankedReminders(now)) {
    const result = await deps.emailSender.sendBanked({
      to: reminder.recipientEmail,
      recipientName: reminder.recipientName,
      senderName: reminder.senderName,
      giftUrl: deps.giftUrl(reminder.setId),
    })

    if (result.success) {
      await deps.reminderRepository.markBankedReminderSent(reminder.setId, now.toISOString())
      sent++
    } else {
      failed++
    }
  }

  return { sent, failed }
}
