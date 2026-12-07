import { act, fireEvent, render, screen } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCurrentPoint } from '../lib/location'
import { reversePlace, type Place } from '../lib/places'
import { deferred, fakeTimersUser, failOnConsoleError } from '../test/utils'
import { PickOnMapDialog } from './PickOnMapDialog'

vi.mock('../lib/places', () => ({ reversePlace: vi.fn() }))
vi.mock('../lib/location', () => ({ getCurrentPoint: vi.fn() }))

// The real map is tested in PickerMap.test.tsx. This one shows what the dialog passes it, and has
// buttons that act like clicking the map.
vi.mock('./PickerMap', () => ({
  PickerMap: ({ point, flyTo, onPick }: { point: readonly number[] | null; flyTo: readonly number[] | null; onPick: (p: [number, number]) => void }) => (
    <div>
      <p>pin at {point ? point.join(',') : 'none'}</p>
      <p>fly to {flyTo ? flyTo.join(',') : 'none'}</p>
      <button type="button" onClick={() => onPick([-97.2, 49.9])}>
        click map
      </button>
      <button type="button" onClick={() => onPick([-97.3, 49.95])}>
        drag pin
      </button>
    </div>
  ),
}))

// jsdom's <dialog> can't open as a modal, so give it the two methods the dialog uses.
const realShowModal = HTMLDialogElement.prototype.showModal
const realClose = HTMLDialogElement.prototype.close
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => {
  HTMLDialogElement.prototype.showModal = realShowModal
  HTMLDialogElement.prototype.close = realClose
})

const admin: Place = {
  name: 'Administration Building',
  detail: '66 Chancellors Circle, Winnipeg',
  label: 'Administration Building, 66 Chancellors Circle, Winnipeg',
  coordinates: [-97.2, 49.9],
}

const onPick = vi.fn()
const onClose = vi.fn()
let user: ReturnType<typeof userEvent.setup>

beforeEach(() => {
  user = fakeTimersUser()
  onPick.mockReset()
  onClose.mockReset()
  vi.mocked(reversePlace).mockReset()
  vi.mocked(getCurrentPoint).mockReset()
})

function openDialog(start: readonly number[] | null = null) {
  render(<PickOnMapDialog title="Leaving from" start={start} onPick={onPick} onClose={onClose} />)
}

// The map loads lazily, so wait for it.
const mapLoaded = () => screen.findByRole('button', { name: 'click map' })
// The address is looked up once the pin has been still for 400 ms.
const pinSettles = () => act(() => vi.advanceTimersByTimeAsync(400))
const status = () => screen.getByRole('status')
const useThis = () => screen.getByRole('button', { name: 'Use this location' })

describe('PickOnMapDialog', () => {
  it('opens as a modal titled with the field, with no pin yet', async () => {
    openDialog()
    const dialog = screen.getByRole('dialog', { name: 'Leaving from' })
    expect(dialog).toHaveAttribute('open')
    expect(screen.getByText('Click the map to drop a pin, then drag it to the exact spot.')).toBeInTheDocument()
    await mapLoaded()
    expect(screen.getByText('pin at none')).toBeInTheDocument()
    expect(status()).toHaveTextContent('No spot picked yet.')
    expect(useThis()).toBeDisabled()
  })

  it('shows a grey box until the map code has loaded', async () => {
    // A fresh copy, because once one test has loaded the map code it stays loaded.
    vi.resetModules()
    const { PickOnMapDialog: FreshDialog } = await import('./PickOnMapDialog')
    render(<FreshDialog title="Leaving from" onPick={onPick} onClose={onClose} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('.animate-pulse')).toBeInTheDocument()

    await mapLoaded()
    expect(dialog.querySelector('.animate-pulse')).not.toBeInTheDocument()
  })

  it('looks up the address once the pin settles, then hands it back and closes', async () => {
    vi.mocked(reversePlace).mockResolvedValue(admin)
    openDialog()
    await user.click(await mapLoaded())

    expect(screen.getByText('pin at -97.2,49.9')).toBeInTheDocument()
    expect(status()).toHaveTextContent('Looking up the address…')
    expect(reversePlace).not.toHaveBeenCalled()

    await pinSettles()
    expect(reversePlace).toHaveBeenCalledWith([-97.2, 49.9])
    expect(status()).toHaveTextContent('Administration Building')
    expect(status()).toHaveTextContent('66 Chancellors Circle, Winnipeg')

    await user.click(useThis())
    expect(onPick).toHaveBeenCalledWith(admin)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open')
  })

  it('only looks up where the pin ends up when it moves quickly', async () => {
    vi.mocked(reversePlace).mockResolvedValue(admin)
    openDialog()
    await user.click(await mapLoaded())
    await act(() => vi.advanceTimersByTimeAsync(200))
    await user.click(screen.getByRole('button', { name: 'drag pin' }))
    await pinSettles()

    expect(reversePlace).toHaveBeenCalledTimes(1)
    expect(reversePlace).toHaveBeenCalledWith([-97.3, 49.95])
  })

  it('forgets the old address while the pin moves, so it cannot be picked', async () => {
    vi.mocked(reversePlace).mockResolvedValue(admin)
    openDialog()
    await user.click(await mapLoaded())
    await pinSettles()
    expect(useThis()).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'drag pin' }))
    expect(useThis()).toBeDisabled()
    expect(status()).toHaveTextContent('Looking up the address…')
  })

  it('refuses a spot outside Manitoba', async () => {
    vi.mocked(reversePlace).mockResolvedValue(null)
    openDialog()
    await user.click(await mapLoaded())
    await pinSettles()
    expect(status()).toHaveTextContent('That spot is outside Manitoba. Pick a place in Manitoba.')
    expect(useThis()).toBeDisabled()
  })

  it('says so when the address cannot be looked up', async () => {
    vi.mocked(reversePlace).mockRejectedValue(new Error('offline'))
    openDialog()
    await user.click(await mapLoaded())
    await pinSettles()
    expect(status()).toHaveTextContent("Couldn't look up this address. Check your connection, then move the pin to try again.")
    expect(useThis()).toBeDisabled()
  })

  it('ignores an address that arrives after the pin moved again', async () => {
    const slow = deferred<Place | null>()
    vi.mocked(reversePlace).mockReturnValueOnce(slow.promise).mockResolvedValue({ ...admin, name: 'Second spot' })
    openDialog()
    await user.click(await mapLoaded())
    await pinSettles()

    await user.click(screen.getByRole('button', { name: 'drag pin' }))
    await act(async () => slow.resolve(admin))
    expect(status()).toHaveTextContent('Looking up the address…')

    await pinSettles()
    expect(status()).toHaveTextContent('Second spot')
  })

  it('ignores a failed lookup that arrives after the pin moved again', async () => {
    const slow = deferred<Place | null>()
    vi.mocked(reversePlace).mockReturnValueOnce(slow.promise).mockResolvedValue(admin)
    openDialog()
    await user.click(await mapLoaded())
    await pinSettles()

    await user.click(screen.getByRole('button', { name: 'drag pin' }))
    await act(async () => slow.reject(new Error('offline')))
    expect(status()).toHaveTextContent('Looking up the address…')
  })

  it('starts with the pin on the place picked before and looks up its address', async () => {
    vi.mocked(reversePlace).mockResolvedValue(admin)
    openDialog([-97.2, 49.9])
    await mapLoaded()

    expect(screen.getByText('pin at -97.2,49.9')).toBeInTheDocument()
    expect(status()).toHaveTextContent('Looking up the address…')
    await pinSettles()
    expect(status()).toHaveTextContent('Administration Building')
  })

  describe('use my current location', () => {
    it('moves the pin and the map to where the user is', async () => {
      vi.mocked(getCurrentPoint).mockResolvedValue([-97.05, 49.88])
      vi.mocked(reversePlace).mockResolvedValue(admin)
      openDialog()
      await mapLoaded()

      await user.click(screen.getByRole('button', { name: 'Use my current location' }))

      expect(await screen.findByText('pin at -97.05,49.88')).toBeInTheDocument()
      expect(screen.getByText('fly to -97.05,49.88')).toBeInTheDocument()
      await pinSettles()
      expect(reversePlace).toHaveBeenCalledWith([-97.05, 49.88])
    })

    it('shows "Finding you…" and disables the button while waiting', async () => {
      const here = deferred<[number, number]>()
      vi.mocked(getCurrentPoint).mockReturnValue(here.promise)
      openDialog()
      await mapLoaded()

      await user.click(screen.getByRole('button', { name: 'Use my current location' }))
      expect(screen.getByRole('button', { name: 'Finding you…' })).toBeDisabled()

      await act(async () => here.resolve([-97.05, 49.88]))
      expect(screen.getByRole('button', { name: 'Use my current location' })).toBeEnabled()
    })

    it("shows why the location couldn't be found, and clears it once the pin moves", async () => {
      vi.mocked(getCurrentPoint).mockRejectedValue(new Error('Location access is blocked.'))
      openDialog()
      await user.click(screen.getByRole('button', { name: 'Use my current location' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Location access is blocked.')
      expect(screen.getByText('pin at none')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'click map' }))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('falls back to a general message for an unexpected error', async () => {
      vi.mocked(getCurrentPoint).mockRejectedValue('denied')
      openDialog()
      await user.click(screen.getByRole('button', { name: 'Use my current location' }))
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't find your location.")
    })
  })

  describe('closing', () => {
    it('closes with the close button, without picking', async () => {
      openDialog()
      await user.click(screen.getByRole('button', { name: 'Close' }))
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onPick).not.toHaveBeenCalled()
    })

    it('closes when the backdrop is clicked', () => {
      openDialog()
      fireEvent.click(screen.getByRole('dialog'))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('stays open when something inside it is clicked', async () => {
      openDialog()
      await user.click(screen.getByText('Leaving from'))
      expect(onClose).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog')).toHaveAttribute('open')
    })

    it('does nothing when "Use this location" is somehow pressed without a place', async () => {
      failOnConsoleError()
      openDialog()
      fireEvent.click(useThis())
      expect(onPick).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
      await mapLoaded()
    })
  })
})
