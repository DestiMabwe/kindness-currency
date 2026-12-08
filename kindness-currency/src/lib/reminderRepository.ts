import type { SupabaseClient } from '@supabase/supabase-js'
import type { CouponStatus, ReminderFrequency } from '@/schemas/couponSchema'
import { isReminderDue } from './reminderEngine'
import { flags } from '@/lib/flags'

export type DueReminder = {
  setId: string
  recipientEmail: string
  recipientName: string
  senderName: string
  frequency: ReminderFrequency
}

export type DueBankedReminder = {
  setId: string
  recipientEmail: string
  recipientName: string
  senderName: string
}

type DueCandidateRow = {
  id: string
  sender_name: string
  recipient_name: string
  recipient_user_id: string
  opened_at: string | null
  reminder_frequency: ReminderFrequency
  reminder_last_sent_at: string | null
  coupons: { status: CouponStatus }[]
  // Only selected while flags.expiryPledge is on (the columns come from the expiry migration).
  recipient_choice?: string | null
  pledged_at?: string | null
  banked_reminder_sent_at?: string | null
}

type BankedRow = {
  id: string
  sender_name: string
  recipient_name: string
  recipient_user_id: string
  coupons: { status: CouponStatus }[]
}

/** Cadence reminders stop for a declined or expired set, and wait while a banked slot is still pending. */
function isCadenceReminderAllowed(row: DueCandidateRow): boolean {
  if (row.recipient_choice === 'declined' || row.pledged_at) return false
  if (row.recipient_choice === 'banked' && !row.banked_reminder_sent_at) return false
  return true
}

export function createReminderRepository(supabase: SupabaseClient) {
  return {
    /**
     * Sets whose chosen cadence has elapsed and haven't been fully redeemed
     * yet, paired with the recipient's email resolved via the Supabase admin
     * API — only a recipient who linked their account (recipient_user_id) is
     * reachable, since coupon_sets stores no recipient email of its own.
     */
    async findDueReminders(now: Date): Promise<DueReminder[]> {
      // A plain string (not a literal union) so the client doesn't try to type-parse the conditional.
      const candidateColumns: string = flags.expiryPledge
        ? 'id, sender_name, recipient_name, recipient_user_id, opened_at, reminder_frequency, reminder_last_sent_at, recipient_choice, pledged_at, banked_reminder_sent_at, coupons(status)'
        : 'id, sender_name, recipient_name, recipient_user_id, opened_at, reminder_frequency, reminder_last_sent_at, coupons(status)'
      const { data, error } = await supabase
        .from('coupon_sets')
        .select(candidateColumns)
        .not('reminder_frequency', 'is', null)
        .not('recipient_user_id', 'is', null)

      if (error || !data) return []

      const dueRows = (data as unknown as DueCandidateRow[]).filter((row) =>
        isCadenceReminderAllowed(row) &&
        isReminderDue(
          {
            frequency: row.reminder_frequency,
            openedAt: row.opened_at,
            lastSentAt: row.reminder_last_sent_at,
            allRedeemed: row.coupons.every((c) => c.status === 'redeemed'),
          },
          now
        )
      )

      if (dueRows.length === 0) return []

      const { data: userList, error: userError } = await supabase.auth.admin.listUsers({ perPage: 1000 })
      if (userError) return []

      const emailByUserId = new Map(userList.users.filter((u) => u.email).map((u) => [u.id, u.email as string]))

      const reminders: DueReminder[] = []
      for (const row of dueRows) {
        const recipientEmail = emailByUserId.get(row.recipient_user_id)
        if (!recipientEmail) continue
        reminders.push({
          setId: row.id,
          recipientEmail,
          recipientName: row.recipient_name,
          senderName: row.sender_name,
          frequency: row.reminder_frequency,
        })
      }
      return reminders
    },

    /**
     * Banked gifts whose chosen reminder slot has arrived, not yet emailed, not expired and not fully
     * redeemed. Like cadence reminders, only a recipient who linked their account can be reached.
     */
    async findDueBankedReminders(now: Date): Promise<DueBankedReminder[]> {
      if (!flags.expiryPledge) return []

      const { data, error } = await supabase
        .from('coupon_sets')
        .select('id, sender_name, recipient_name, recipient_user_id, coupons(status)')
        .eq('recipient_choice', 'banked')
        .is('banked_reminder_sent_at', null)
        .is('pledged_at', null)
        .not('recipient_user_id', 'is', null)
        .lte('banked_reminder_at', now.toISOString())
      if (error || !data) return []

      const rows = (data as BankedRow[]).filter((row) => !row.coupons.every((c) => c.status === 'redeemed'))
      if (rows.length === 0) return []

      const { data: userList, error: userError } = await supabase.auth.admin.listUsers({ perPage: 1000 })
      if (userError) return []
      const emailByUserId = new Map(userList.users.filter((u) => u.email).map((u) => [u.id, u.email as string]))

      const reminders: DueBankedReminder[] = []
      for (const row of rows) {
        const recipientEmail = emailByUserId.get(row.recipient_user_id)
        if (!recipientEmail) continue
        reminders.push({ setId: row.id, recipientEmail, recipientName: row.recipient_name, senderName: row.sender_name })
      }
      return reminders
    },

    async markBankedReminderSent(id: string, sentAt: string): Promise<void> {
      await supabase.from('coupon_sets').update({ banked_reminder_sent_at: sentAt }).eq('id', id)
    },

    /** Stamps a set as reminded so the next isReminderDue check anchors from here. */
    async markReminderSent(id: string, sentAt: string): Promise<void> {
      await supabase.from('coupon_sets').update({ reminder_last_sent_at: sentAt }).eq('id', id)
    },
  }
}
