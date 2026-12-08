'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ctaCopy } from '@/constants/ctaCopy'
import { useDialogA11y } from '@/hooks/useDialogA11y'
import { loginHref } from '@/lib/authRedirect'
import type { RecipientChoice, RecipientChoiceInput } from '@/schemas/couponSchema'

export type ChooseGiftResult = { success: true; outcome: string } | { success: false; error: string }

export type GiftChoicePanelProps = {
  setId: string
  senderName: string
  initialChoice: RecipientChoice | null
  initialBankedAt: string | null
  isLoggedIn: boolean
  /** Where the login page should send the recipient back to. */
  redirectTo: string
  chooseAction: (input: RecipientChoiceInput) => Promise<ChooseGiftResult>
}

type View = 'choose' | 'bank' | 'confirmDecline'

function formatSlot(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * The recipient's one-time choice for the whole gift: use it now, bank it for a reminder later, or
 * decline. Declining is final, so it asks first. Banking needs an account (the reminder is emailed), so a
 * recipient who is not signed in is sent to log in instead.
 */
export function GiftChoicePanel({ setId, senderName, initialChoice, initialBankedAt, isLoggedIn, redirectTo, chooseAction }: GiftChoicePanelProps) {
  const router = useRouter()
  const [choice, setChoice] = useState<RecipientChoice | null>(initialChoice)
  const [bankedAt, setBankedAt] = useState<string | null>(initialBankedAt)
  const [view, setView] = useState<View>('choose')
  const [slot, setSlot] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const bankDialogRef = useDialogA11y<HTMLDivElement>(view === 'bank', () => setView('choose'))

  const submit = async (input: RecipientChoiceInput) => {
    setSaving(true)
    setError(null)
    const result = await chooseAction(input)
    setSaving(false)
    if (!result.success) {
      setError(result.error)
      return false
    }
    return true
  }

  const useNow = async () => {
    if (await submit({ setId, choice: 'active' })) setChoice('active')
  }

  const startBanking = () => {
    if (!isLoggedIn) {
      router.push(loginHref(redirectTo))
      return
    }
    setView('bank')
  }

  const confirmBank = async () => {
    // datetime-local is the recipient's local time; the server stores it as a UTC instant.
    const remindAt = new Date(slot).toISOString()
    if (await submit({ setId, choice: 'banked', remindAt })) {
      setChoice('banked')
      setBankedAt(remindAt)
      setView('choose')
    }
  }

  const confirmDecline = async () => {
    if (await submit({ setId, choice: 'declined' })) {
      setChoice('declined')
      setView('choose')
    }
  }

  if (choice) {
    const message =
      choice === 'declined'
        ? ctaCopy.giveChosenDeclined(senderName)
        : choice === 'banked' && bankedAt
          ? ctaCopy.giveChosenBanked(formatSlot(bankedAt))
          : ctaCopy.giveChosenActive
    return (
      <div className="mx-4 mt-4 rounded-2xl border border-[#1A1A2E]/8 bg-white px-4 py-3 text-center text-[13px] leading-relaxed text-[#1A1A2E]">
        {message}
      </div>
    )
  }

  if (view === 'confirmDecline') {
    return (
      <div className="mx-4 mt-4 rounded-2xl border border-[#1A1A2E]/8 bg-white p-4 text-center">
        <div className="text-[15px] font-bold text-[#1A1A2E]">{ctaCopy.giveDeclineConfirmHeading}</div>
        <div className="mt-1 text-[12.5px] leading-relaxed text-[#2C2C2C] opacity-75">{ctaCopy.giveDeclineConfirmBody}</div>
        {error && <div className="mt-2 text-[12.5px] text-[#C2185B]">{error}</div>}
        <div className="mt-3 flex gap-2.5">
          <button
            type="button"
            onClick={() => setView('choose')}
            className="flex-1 rounded-[13px] bg-[#1A1A2E] p-3 font-sans text-[13.5px] font-bold text-white"
          >
            {ctaCopy.giveDeclineKeep}
          </button>
          <button
            type="button"
            onClick={confirmDecline}
            disabled={saving}
            className="flex-1 rounded-[13px] border-[1.5px] border-[#1A1A2E]/16 bg-white p-3 font-sans text-[13.5px] font-semibold text-[#1A1A2E] disabled:opacity-60"
          >
            {ctaCopy.giveDeclineConfirm}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-4 mt-4 rounded-2xl border border-[#1A1A2E]/8 bg-white p-4">
      <div className="text-center text-[14px] font-bold text-[#1A1A2E]">{ctaCopy.giveChoiceHeading}</div>
      {error && view === 'choose' && <div className="mt-2 text-center text-[12.5px] text-[#C2185B]">{error}</div>}
      <div className="mt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={useNow}
          disabled={saving}
          className="w-full rounded-[13px] bg-[#C2185B] p-3 font-sans text-[14px] font-bold text-white disabled:opacity-60"
        >
          {ctaCopy.giveChoiceUseNow}
        </button>
        <button
          type="button"
          onClick={startBanking}
          className="w-full rounded-[13px] border-[1.5px] border-[#1A1A2E]/16 bg-white p-3 font-sans text-[14px] font-semibold text-[#1A1A2E]"
        >
          {ctaCopy.giveChoiceBank}
        </button>
        <button
          type="button"
          onClick={() => setView('confirmDecline')}
          className="w-full p-2 font-sans text-[13px] font-semibold text-[#2C2C2C] opacity-70"
        >
          {ctaCopy.giveChoiceDecline}
        </button>
      </div>

      {view === 'bank' && (
        <div className="fixed inset-0 z-[85] flex items-end bg-[#1A1A2E]/55 backdrop-blur-[3px]">
          <div
            ref={bankDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gift-bank-heading"
            className="w-full rounded-t-[26px] rounded-b-[36px] bg-[#FFF8F0] px-6 pt-6.5 pb-7.5"
          >
            <h2 id="gift-bank-heading" className="text-[21px] font-extrabold text-[#1A1A2E] italic" style={{ fontFamily: 'var(--font-playfair)' }}>
              {ctaCopy.giveBankHeading}
            </h2>
            <label htmlFor="gift-bank-slot" className="mt-4 block text-[12.5px] font-semibold text-[#2C2C2C]">
              {ctaCopy.giveBankLabel}
            </label>
            <input
              id="gift-bank-slot"
              type="datetime-local"
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
              className="mt-1.5 w-full rounded-xl border-[1.5px] border-[#1A1A2E]/16 bg-white p-3 text-[14px] text-[#1A1A2E]"
            />
            {error && <div className="mt-2 text-[12.5px] text-[#C2185B]">{error}</div>}
            <button
              type="button"
              onClick={confirmBank}
              disabled={!slot || saving}
              className="mt-4 w-full rounded-2xl bg-[#C2185B] p-3.5 font-sans text-[14.5px] font-bold text-white disabled:opacity-50"
            >
              {ctaCopy.giveBankConfirm}
            </button>
            <button type="button" onClick={() => setView('choose')} className="mt-2 w-full p-1.5 text-[13.5px] font-semibold text-[#2C2C2C] opacity-70">
              {ctaCopy.giveBankCancel}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
