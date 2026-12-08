import { describe, it, expect, vi } from 'vitest'
import { runReminderJob } from '../reminderJob'

function makeDeps(
  due: { setId: string; recipientEmail: string; recipientName: string; senderName: string; frequency: 'biweekly' }[],
  banked: { setId: string; recipientEmail: string; recipientName: string; senderName: string }[] = []
) {
  const findDueReminders = vi.fn().mockResolvedValue(due)
  const markReminderSent = vi.fn().mockResolvedValue(undefined)
  const findDueBankedReminders = vi.fn().mockResolvedValue(banked)
  const markBankedReminderSent = vi.fn().mockResolvedValue(undefined)
  const send = vi.fn().mockResolvedValue({ success: true })
  const sendBanked = vi.fn().mockResolvedValue({ success: true })
  return {
    reminderRepository: { findDueReminders, markReminderSent, findDueBankedReminders, markBankedReminderSent },
    emailSender: { send, sendBanked },
    giftUrl: (setId: string) => `https://example.test/give/${setId}`,
  }
}

const reminder = (overrides = {}) => ({
  setId: 'set-1',
  recipientEmail: 'sam@example.com',
  recipientName: 'Sam',
  senderName: 'Jordan',
  frequency: 'biweekly' as const,
  ...overrides,
})

describe('runReminderJob', () => {
  it('emails and marks each due reminder as sent', async () => {
    const deps = makeDeps([reminder()])
    const now = new Date('2026-08-25T13:00:00.000Z')

    const result = await runReminderJob(deps, now)

    expect(deps.emailSender.send).toHaveBeenCalledWith({
      to: 'sam@example.com',
      recipientName: 'Sam',
      senderName: 'Jordan',
      giftUrl: 'https://example.test/give/set-1',
    })
    expect(deps.reminderRepository.markReminderSent).toHaveBeenCalledWith('set-1', now.toISOString())
    expect(result).toEqual({ sent: 1, failed: 0 })
  })

  it('does not mark a set as reminded when the send fails', async () => {
    const deps = makeDeps([reminder()])
    deps.emailSender.send.mockResolvedValue({ success: false })

    const result = await runReminderJob(deps, new Date('2026-08-25T13:00:00.000Z'))

    expect(deps.reminderRepository.markReminderSent).not.toHaveBeenCalled()
    expect(result).toEqual({ sent: 0, failed: 1 })
  })

  it('keeps processing the rest of the batch after one send fails', async () => {
    const deps = makeDeps([reminder({ setId: 'set-1', recipientEmail: 'a@example.com' }), reminder({ setId: 'set-2', recipientEmail: 'b@example.com' })])
    deps.emailSender.send.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true })

    const result = await runReminderJob(deps, new Date('2026-08-25T13:00:00.000Z'))

    expect(deps.reminderRepository.markReminderSent).toHaveBeenCalledTimes(1)
    expect(deps.reminderRepository.markReminderSent).toHaveBeenCalledWith('set-2', expect.any(String))
    expect(result).toEqual({ sent: 1, failed: 1 })
  })

  describe('banked reminders', () => {
    const banked = (overrides = {}) => ({
      setId: 'banked-1',
      recipientEmail: 'sam@example.com',
      recipientName: 'Sam',
      senderName: 'Jordan',
      ...overrides,
    })

    it('emails a banked gift whose slot has arrived, and marks it sent so it only fires once', async () => {
      const deps = makeDeps([], [banked()])
      const now = new Date('2026-08-25T09:00:00.000Z')

      const result = await runReminderJob(deps, now)

      expect(deps.emailSender.sendBanked).toHaveBeenCalledWith({
        to: 'sam@example.com',
        recipientName: 'Sam',
        senderName: 'Jordan',
        giftUrl: 'https://example.test/give/banked-1',
      })
      expect(deps.emailSender.send).not.toHaveBeenCalled()
      expect(deps.reminderRepository.markBankedReminderSent).toHaveBeenCalledWith('banked-1', now.toISOString())
      expect(result).toEqual({ sent: 1, failed: 0 })
    })

    it('leaves a banked reminder unmarked when the send fails, so the next run retries it', async () => {
      const deps = makeDeps([], [banked()])
      deps.emailSender.sendBanked.mockResolvedValue({ success: false })

      const result = await runReminderJob(deps, new Date('2026-08-25T09:00:00.000Z'))

      expect(deps.reminderRepository.markBankedReminderSent).not.toHaveBeenCalled()
      expect(result).toEqual({ sent: 0, failed: 1 })
    })

    it('counts cadence and banked emails together', async () => {
      const deps = makeDeps([reminder()], [banked()])

      const result = await runReminderJob(deps, new Date('2026-08-25T13:00:00.000Z'))

      expect(result).toEqual({ sent: 2, failed: 0 })
    })

    it('runs cadence reminders only at their usual 13:00 UTC hour, though banked ones are checked every hour', async () => {
      const deps = makeDeps([reminder()], [banked()])

      const result = await runReminderJob(deps, new Date('2026-08-25T09:00:00.000Z'))

      expect(deps.reminderRepository.findDueReminders).not.toHaveBeenCalled()
      expect(deps.emailSender.send).not.toHaveBeenCalled()
      expect(deps.emailSender.sendBanked).toHaveBeenCalledOnce()
      expect(result).toEqual({ sent: 1, failed: 0 })
    })
  })
})

