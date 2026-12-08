import { describe, it, expect, vi, afterEach } from 'vitest'
import { flags } from '@/lib/flags'
import { createReminderRepository } from '../reminderRepository'

function makeChain({
  rows,
  users = [],
}: {
  rows: unknown[]
  users?: { id: string; email: string }[]
}) {
  const not2 = vi.fn().mockResolvedValue({ data: rows, error: null })
  const not1 = vi.fn().mockReturnValue({ not: not2 })
  const select = vi.fn().mockReturnValue({ not: not1 })
  const from = vi.fn().mockReturnValue({ select })
  const listUsers = vi.fn().mockResolvedValue({ data: { users }, error: null })
  const supabase = { from, auth: { admin: { listUsers } } }
  return { supabase, from, select, not1, not2, listUsers }
}

const row = (overrides = {}) => ({
  id: 'set-1',
  sender_name: 'Jordan',
  recipient_name: 'Sam',
  recipient_user_id: 'user-1',
  opened_at: '2026-08-01T00:00:00.000Z',
  reminder_frequency: 'biweekly',
  reminder_last_sent_at: null,
  coupons: [{ status: 'sent' }],
  ...overrides,
})

describe('ReminderRepository', () => {
  describe('findDueReminders', () => {
    it('includes a due set with a resolvable recipient email', async () => {
      const { supabase } = makeChain({ rows: [row()], users: [{ id: 'user-1', email: 'sam@example.com' }] })
      const repo = createReminderRepository(supabase as never)

      const result = await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(result).toEqual([
        { setId: 'set-1', recipientEmail: 'sam@example.com', recipientName: 'Sam', senderName: 'Jordan', frequency: 'biweekly' },
      ])
    })

    it('scopes the query to sets with a chosen frequency and a linked recipient', async () => {
      const { supabase, not1, not2 } = makeChain({ rows: [] })
      const repo = createReminderRepository(supabase as never)

      await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(not1).toHaveBeenCalledWith('reminder_frequency', 'is', null)
      expect(not2).toHaveBeenCalledWith('recipient_user_id', 'is', null)
    })

    it('excludes a set whose reminder interval has not elapsed yet', async () => {
      const { supabase } = makeChain({
        rows: [row({ opened_at: '2026-08-24T00:00:00.000Z' })],
        users: [{ id: 'user-1', email: 'sam@example.com' }],
      })
      const repo = createReminderRepository(supabase as never)

      const result = await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(result).toEqual([])
    })

    it('excludes a set where every coupon has already been redeemed', async () => {
      const { supabase } = makeChain({
        rows: [row({ coupons: [{ status: 'redeemed' }] })],
        users: [{ id: 'user-1', email: 'sam@example.com' }],
      })
      const repo = createReminderRepository(supabase as never)

      const result = await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(result).toEqual([])
    })

    it('skips a due set whose recipient email cannot be resolved', async () => {
      const { supabase } = makeChain({ rows: [row()], users: [] })
      const repo = createReminderRepository(supabase as never)

      const result = await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(result).toEqual([])
    })

    it('does not call the admin API when no set is due', async () => {
      const { supabase, listUsers } = makeChain({ rows: [row({ opened_at: '2026-08-24T00:00:00.000Z' })] })
      const repo = createReminderRepository(supabase as never)

      await repo.findDueReminders(new Date('2026-08-25T00:00:00.000Z'))

      expect(listUsers).not.toHaveBeenCalled()
    })
  })

  describe('markReminderSent', () => {
    it('stamps reminder_last_sent_at for the given set', async () => {
      const eq = vi.fn().mockResolvedValue({ data: null, error: null })
      const update = vi.fn().mockReturnValue({ eq })
      const from = vi.fn().mockReturnValue({ update })
      const repo = createReminderRepository({ from } as never)

      await repo.markReminderSent('set-1', '2026-08-25T00:00:00.000Z')

      expect(update).toHaveBeenCalledWith({ reminder_last_sent_at: '2026-08-25T00:00:00.000Z' })
      expect(eq).toHaveBeenCalledWith('id', 'set-1')
    })
  })

  describe('with the expiry pledge feature on', () => {
    afterEach(() => {
      Object.assign(flags, { expiryPledge: false })
    })

    /** A recording fake whose every filter returns the same chain, awaited like the real builder. */
    function makeRecordingChain(rows: unknown[], users: { id: string; email: string }[] = []) {
      const calls: { method: string; args: unknown[] }[] = []
      const chain: Record<string, unknown> = {}
      for (const method of ['select', 'update', 'eq', 'is', 'not', 'lte']) {
        chain[method] = (...args: unknown[]) => (calls.push({ method, args }), chain)
      }
      chain.then = (resolve: (r: unknown) => unknown) => resolve({ data: rows, error: null })
      const from = vi.fn(() => chain)
      const listUsers = vi.fn().mockResolvedValue({ data: { users }, error: null })
      return { supabase: { from, auth: { admin: { listUsers } } }, calls, from }
    }

    const bankedRow = (overrides = {}) => ({
      id: 'set-1',
      sender_name: 'Jordan',
      recipient_name: 'Sam',
      recipient_user_id: 'user-1',
      coupons: [{ status: 'sent' }],
      ...overrides,
    })
    const NOW = new Date('2026-08-25T09:00:00.000Z')

    it('finds a banked gift whose slot has arrived, paired with the recipient email', async () => {
      Object.assign(flags, { expiryPledge: true })
      const { supabase, calls } = makeRecordingChain([bankedRow()], [{ id: 'user-1', email: 'sam@example.com' }])

      const result = await createReminderRepository(supabase as never).findDueBankedReminders(NOW)

      expect(result).toEqual([{ setId: 'set-1', recipientEmail: 'sam@example.com', recipientName: 'Sam', senderName: 'Jordan' }])
      expect(calls).toEqual(
        expect.arrayContaining([
          { method: 'eq', args: ['recipient_choice', 'banked'] },
          { method: 'is', args: ['banked_reminder_sent_at', null] },
          { method: 'is', args: ['pledged_at', null] },
          { method: 'lte', args: ['banked_reminder_at', NOW.toISOString()] },
        ])
      )
    })

    it('skips a banked gift that has since been fully redeemed', async () => {
      Object.assign(flags, { expiryPledge: true })
      const { supabase } = makeRecordingChain(
        [bankedRow({ coupons: [{ status: 'redeemed' }] })],
        [{ id: 'user-1', email: 'sam@example.com' }]
      )

      expect(await createReminderRepository(supabase as never).findDueBankedReminders(NOW)).toEqual([])
    })

    it('does not even query while the feature is off, so it cannot depend on the new columns', async () => {
      const { supabase, from } = makeRecordingChain([bankedRow()])

      expect(await createReminderRepository(supabase as never).findDueBankedReminders(NOW)).toEqual([])
      expect(from).not.toHaveBeenCalled()
    })

    it('stamps a banked reminder as sent', async () => {
      const { supabase, calls } = makeRecordingChain([])

      await createReminderRepository(supabase as never).markBankedReminderSent('set-1', NOW.toISOString())

      expect(calls).toEqual(
        expect.arrayContaining([
          { method: 'update', args: [{ banked_reminder_sent_at: NOW.toISOString() }] },
          { method: 'eq', args: ['id', 'set-1'] },
        ])
      )
    })

    it('stops cadence reminders for a declined or expired set, and holds them while a banked slot is still waiting', async () => {
      Object.assign(flags, { expiryPledge: true })
      const cadence = (overrides = {}) => row({ opened_at: '2026-01-01T00:00:00.000Z', ...overrides })
      const { supabase } = makeChain({
        rows: [
          cadence({ id: 'ok', recipient_choice: 'active', pledged_at: null, banked_reminder_sent_at: null }),
          cadence({ id: 'declined', recipient_choice: 'declined' }),
          cadence({ id: 'expired', recipient_choice: null, pledged_at: '2026-08-01T00:00:00.000Z' }),
          cadence({ id: 'waiting', recipient_choice: 'banked', banked_reminder_sent_at: null }),
          cadence({ id: 'after-slot', recipient_choice: 'banked', banked_reminder_sent_at: '2026-08-20T00:00:00.000Z' }),
        ],
        users: [{ id: 'user-1', email: 'sam@example.com' }],
      })

      const result = await createReminderRepository(supabase as never).findDueReminders(NOW)

      expect(result.map((r) => r.setId)).toEqual(['ok', 'after-slot'])
    })
  })
})

