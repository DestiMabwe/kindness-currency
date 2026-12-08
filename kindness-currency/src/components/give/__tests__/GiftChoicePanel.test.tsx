import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GiftChoicePanel } from '../GiftChoicePanel'
import { ctaCopy } from '@/constants/ctaCopy'

const routerPush = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: routerPush }) }))

const SET_ID = 'aaaaaaaa-0000-4000-8000-000000000001'

function renderPanel(overrides: Partial<React.ComponentProps<typeof GiftChoicePanel>> = {}) {
  const chooseAction = overrides.chooseAction ?? vi.fn().mockResolvedValue({ success: true, outcome: 'active' })
  render(
    <GiftChoicePanel
      setId={SET_ID}
      senderName="Jordan"
      initialChoice={null}
      initialBankedAt={null}
      isLoggedIn={true}
      redirectTo={`/give/${SET_ID}`}
      {...overrides}
      chooseAction={chooseAction}
    />
  )
  return { chooseAction }
}

describe('GiftChoicePanel', () => {
  beforeEach(() => {
    routerPush.mockReset()
  })

  it('offers the three choices before the recipient has chosen', () => {
    renderPanel()

    expect(screen.getByRole('button', { name: ctaCopy.giveChoiceUseNow })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: ctaCopy.giveChoiceBank })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: ctaCopy.giveChoiceDecline })).toBeInTheDocument()
  })

  it('uses the gift now with one tap, with no sign-in needed', async () => {
    const { chooseAction } = renderPanel({ isLoggedIn: false })

    await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceUseNow }))

    expect(chooseAction).toHaveBeenCalledWith({ setId: SET_ID, choice: 'active' })
    expect(await screen.findByText(ctaCopy.giveChosenActive)).toBeInTheDocument()
  })

  describe('banking', () => {
    it('asks for a reminder time, and will not confirm until one is picked', async () => {
      const { chooseAction } = renderPanel()

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceBank }))

      const confirm = screen.getByRole('button', { name: ctaCopy.giveBankConfirm })
      expect(confirm).toBeDisabled()
      expect(chooseAction).not.toHaveBeenCalled()
    })

    it('banks the gift with the chosen slot as a UTC instant', async () => {
      const { chooseAction } = renderPanel({ chooseAction: vi.fn().mockResolvedValue({ success: true, outcome: 'banked' }) })
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceBank }))

      fireEvent.change(screen.getByLabelText(ctaCopy.giveBankLabel), { target: { value: '2030-01-05T09:00' } })
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveBankConfirm }))

      await waitFor(() =>
        expect(chooseAction).toHaveBeenCalledWith({
          setId: SET_ID,
          choice: 'banked',
          // The picker is in the recipient's local time; what is sent is that same moment in UTC.
          remindAt: new Date('2030-01-05T09:00').toISOString(),
        })
      )
    })

    it('sends a recipient who is not signed in to log in instead of banking', async () => {
      const { chooseAction } = renderPanel({ isLoggedIn: false })

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceBank }))

      expect(routerPush).toHaveBeenCalledWith(expect.stringContaining('/login'))
      expect(chooseAction).not.toHaveBeenCalled()
    })

    it('shows the soft error from the server and keeps the picker open', async () => {
      renderPanel({ chooseAction: vi.fn().mockResolvedValue({ success: false, error: ctaCopy.bankSlotAfterExpiry }) })
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceBank }))
      fireEvent.change(screen.getByLabelText(ctaCopy.giveBankLabel), { target: { value: '2030-01-05T09:00' } })

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveBankConfirm }))

      expect(await screen.findByText(ctaCopy.bankSlotAfterExpiry)).toBeInTheDocument()
      expect(screen.getByLabelText(ctaCopy.giveBankLabel)).toBeInTheDocument()
    })
  })

  describe('declining', () => {
    it('asks to confirm first, because declining cannot be undone', async () => {
      const { chooseAction } = renderPanel()

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceDecline }))

      expect(screen.getByText(ctaCopy.giveDeclineConfirmHeading)).toBeInTheDocument()
      expect(chooseAction).not.toHaveBeenCalled()
    })

    it('keeps the gift when the recipient backs out', async () => {
      const { chooseAction } = renderPanel()
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceDecline }))

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveDeclineKeep }))

      expect(chooseAction).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: ctaCopy.giveChoiceUseNow })).toBeInTheDocument()
    })

    it('declines the whole gift once confirmed and says so kindly', async () => {
      const { chooseAction } = renderPanel({ chooseAction: vi.fn().mockResolvedValue({ success: true, outcome: 'declined' }) })
      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveChoiceDecline }))

      await userEvent.click(screen.getByRole('button', { name: ctaCopy.giveDeclineConfirm }))

      await waitFor(() => expect(screen.getByText(ctaCopy.giveChosenDeclined('Jordan'))).toBeInTheDocument())
      expect(chooseAction).toHaveBeenCalledWith({ setId: SET_ID, choice: 'declined' })
    })
  })

  describe('after a choice was already made', () => {
    it('shows a banked gift with its reminder slot, and no choice buttons', () => {
      renderPanel({ initialChoice: 'banked', initialBankedAt: '2030-01-05T09:00:00.000Z' })

      expect(screen.getByText(/Banked/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: ctaCopy.giveChoiceDecline })).not.toBeInTheDocument()
    })

    it('shows a declined gift as final, with nothing to choose', () => {
      renderPanel({ initialChoice: 'declined' })

      expect(screen.getByText(ctaCopy.giveChosenDeclined('Jordan'))).toBeInTheDocument()
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
  })
})
