import { NextResponse } from 'next/server'
import { flags } from '@/lib/flags'
import { createServiceClient } from '@/lib/supabase/service'
import { createExpiryRepository } from '@/lib/expiryRepository'
import { createPaystackClient } from '@/lib/paystack/client'
import { runExpiryJob } from '@/lib/expiryJob'

/**
 * Daily Vercel Cron (see vercel.json): pledges and refunds expired, unredeemed, non-declined sets.
 * Same bearer-secret check as /api/cron/send-reminders. Does nothing at all while
 * flags.expiryPledge is off, and refuses to run without a Paystack key rather than pledge a set it
 * could not refund.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!flags.expiryPledge) return NextResponse.json({ disabled: true })

  const paystackKey = process.env.PAYSTACK_SECRET_KEY
  if (!paystackKey) return NextResponse.json({ error: 'Not configured' }, { status: 500 })

  const result = await runExpiryJob(
    { repo: createExpiryRepository(createServiceClient()), paystack: createPaystackClient(paystackKey) },
    new Date()
  )
  return NextResponse.json(result)
}
