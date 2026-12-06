import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findMyPlace } from '../lib/location'
import { searchPlaces, type Place } from '../lib/places'
import { deferred, fakeTimersUser } from '../test/utils'
import { AddressInput } from './AddressInput'

vi.mock('../lib/places', () => ({ searchPlaces: vi.fn() }))
vi.mock('../lib/location', () => ({ findMyPlace: vi.fn() }))
vi.mock('./PickOnMapDialog', () => ({
  PickOnMapDialog: ({ title, start, onPick, onClose }: { title: string; start: readonly number[] | null; onPick: (place: Place) => void; onClose: () => void }) => (
    <div role="dialog" aria-label={`map for ${title}`}>
      <p>starts at {start ? start.join(',') : 'nowhere'}</p>
      <button type="button" onClick={() => onPick(pinned)}>drop pin</button>
      <button type="button" onClick={onClose}>close map</button>
    </div>
  ),
}))

function place(name: string): Place {
  return { name, detail: 'Winnipeg', label: `${name}, Winnipeg`, coordinates: [-97.1, 49.8] }
}
const pembina = place('Pembina Hwy')
const portage = place('Portage Ave')
const polo = { ...place('Polo Park'), detail: '' }
const pinned = place('Dropped pin')

const onChange = vi.fn()
const onSelect = vi.fn()

// AddressInput is controlled, so keep its value like a page would.
function Harness(props: Partial<Parameters<typeof AddressInput>[0]>) {
  const [value, setValue] = useState('')
  return (
    <AddressInput
      label="Leaving from"
      value={value}
      onChange={(text) => {
        setValue(text)
        onChange(text)
      }}
      onSelect={(picked) => {
        setValue(picked.label)
        onSelect(picked)
      }}
      {...props}
    />
  )
}

let user: ReturnType<typeof userEvent.setup>

function renderInput(props: Partial<Parameters<typeof AddressInput>[0]> = {}) {
  render(<Harness {...props} />)
  return screen.getByRole('combobox', { name: 'Leaving from' })
}

// Let the 300 ms debounce run out and the search answer.
const waitForSearch = () => act(() => vi.advanceTimersByTimeAsync(300))

async function typeAndSearch(text: string, results: Place[] = [pembina, portage, polo]) {
  vi.mocked(searchPlaces).mockResolvedValue(results)
  const input = renderInput()
  await user.type(input, text)
  await waitForSearch()
  return input
}

beforeEach(() => {
  user = fakeTimersUser()
  onChange.mockReset()
  onSelect.mockReset()
  vi.mocked(searchPlaces).mockReset()
  vi.mocked(findMyPlace).mockReset()
})

describe('AddressInput', () => {
  it('does not search fewer than 3 letters', async () => {
    const input = renderInput()
    await user.type(input, 'Pe')
    await waitForSearch()
    expect(onChange).toHaveBeenLastCalledWith('Pe')
    expect(searchPlaces).not.toHaveBeenCalled()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows suggestions once typing pauses, searching only once', async () => {
    vi.mocked(searchPlaces).mockResolvedValue([pembina, portage, polo])
    const input = renderInput()

    await user.type(input, 'Pembina')
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(searchPlaces).not.toHaveBeenCalled()

    await waitForSearch()

    expect(searchPlaces).toHaveBeenCalledTimes(1)
    expect(searchPlaces).toHaveBeenCalledWith('Pembina', expect.any(AbortSignal))
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const options = screen.getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual(['Pembina HwyWinnipeg', 'Portage AveWinnipeg', 'Polo Park'])
    expect(screen.getByText('Search by Photon · © OpenStreetMap contributors')).toBeInTheDocument()
  })

  it('picks a suggestion with the mouse', async () => {
    const input = await typeAndSearch('Pembina')
    await user.click(screen.getByRole('option', { name: /Portage Ave/ }))
    expect(onSelect).toHaveBeenCalledWith(portage)
    expect(input).toHaveValue('Portage Ave, Winnipeg')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('moves through suggestions with the arrow keys and picks with Enter', async () => {
    const input = await typeAndSearch('Pembina')
    const listId = screen.getByRole('listbox').id

    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-0`)
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}') // wraps from the last back to the first
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-0`)

    await user.keyboard('{ArrowUp}') // and from the first to the last
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-2`)
    await user.keyboard('{ArrowUp}')
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-1`)

    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(portage)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('starts from the last suggestion with ArrowUp and follows the mouse', async () => {
    const input = await typeAndSearch('Pembina')
    const listId = screen.getByRole('listbox').id

    await user.keyboard('{ArrowUp}')
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-2`)

    await user.hover(screen.getAllByRole('option')[0])
    expect(input).toHaveAttribute('aria-activedescendant', `${listId}-0`)
  })

  it('does not pick with Enter until a suggestion is chosen', async () => {
    await typeAndSearch('Pembina')
    await user.keyboard('{Enter}')
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('closes with Escape and reopens with the arrow keys', async () => {
    const input = await typeAndSearch('Pembina')
    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')

    await user.keyboard('{Escape}') // already closed: nothing happens
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
  })

  it('ignores the arrow keys while there are no suggestions', async () => {
    const input = renderInput()
    await user.type(input, 'Pe{ArrowDown}{ArrowUp}')
    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  it('says when nothing matches', async () => {
    await typeAndSearch('Nowhere', [])
    expect(screen.getByText('No matches in Manitoba.')).toBeInTheDocument()
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
  })

  it('says when suggestions cannot load', async () => {
    vi.mocked(searchPlaces).mockRejectedValue(new Error('offline'))
    const input = renderInput()
    await user.type(input, 'Pembina')
    await waitForSearch()
    expect(screen.getByText("Couldn't load suggestions. Check your connection.")).toBeInTheDocument()
  })

  it('drops a search that more typing replaced, without an error', async () => {
    const first = deferred<Place[]>()
    vi.mocked(searchPlaces).mockReturnValueOnce(first.promise).mockResolvedValueOnce([pembina])
    const input = renderInput()
    await user.type(input, 'Pem')
    await waitForSearch()

    await user.type(input, 'b')
    const firstSignal = vi.mocked(searchPlaces).mock.calls[0][1]!
    expect(firstSignal.aborted).toBe(true)
    await act(async () => first.reject(new DOMException('Aborted', 'AbortError')))
    expect(screen.queryByText(/Couldn't load suggestions/)).not.toBeInTheDocument()

    await waitForSearch()
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('clears suggestions when the text gets too short', async () => {
    const input = await typeAndSearch('Pembina')
    await user.clear(input)
    await user.type(input, 'Pe')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes on blur and reopens on focus while the text is still what was typed', async () => {
    const input = await typeAndSearch('Pembina')
    await user.tab()
    expect(input).toHaveAttribute('aria-expanded', 'false')

    await user.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'true')
  })

  it('does not reopen on focus after a suggestion was picked', async () => {
    const input = await typeAndSearch('Pembina')
    await user.click(screen.getByRole('option', { name: /Pembina Hwy/ }))
    await user.tab()
    await user.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('uses the current location', async () => {
    const found = deferred<Place>()
    vi.mocked(findMyPlace).mockReturnValue(found.promise)
    const input = renderInput()

    await user.click(screen.getByRole('button', { name: 'Use my current location' }))
    expect(screen.getByRole('button', { name: 'Finding your location…' })).toBeDisabled()

    await act(async () => found.resolve(pembina))
    expect(onSelect).toHaveBeenCalledWith(pembina)
    expect(input).toHaveValue('Pembina Hwy, Winnipeg')
    expect(screen.getByRole('button', { name: 'Use my current location' })).toBeEnabled()
  })

  it('explains why the location cannot be used, until the user types', async () => {
    vi.mocked(findMyPlace).mockRejectedValue(new Error('Location access is blocked.'))
    const input = renderInput()

    await user.click(screen.getByRole('button', { name: 'Use my current location' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Location access is blocked.')
    expect(onSelect).not.toHaveBeenCalled()

    await user.type(input, 'P')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('has a fallback message for odd location errors', async () => {
    vi.mocked(findMyPlace).mockRejectedValue('denied')
    renderInput()
    await user.click(screen.getByRole('button', { name: 'Use my current location' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't find your location.")
  })

  it('picks a spot on the map, starting from the place picked before', async () => {
    const input = renderInput({ selectedPoint: [-97.1, 49.8] })

    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    expect(screen.getByRole('dialog', { name: 'map for Leaving from' })).toHaveTextContent('starts at -97.1,49.8')

    await user.click(screen.getByRole('button', { name: 'drop pin' }))
    expect(onSelect).toHaveBeenCalledWith(pinned)
    expect(input).toHaveValue('Dropped pin, Winnipeg')

    await user.click(screen.getByRole('button', { name: 'close map' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows an error under the field', () => {
    const input = renderInput({ error: 'Pick an address from the list.' })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Pick an address from the list.')
  })

  describe('in the search bar', () => {
    it('has icon buttons named after the field', async () => {
      renderInput({ variant: 'search', placeholder: 'Anywhere' })
      expect(screen.getByPlaceholderText('Anywhere')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Pick Leaving from on the map' }))
      expect(screen.getByRole('dialog')).toHaveTextContent('starts at nowhere')
    })

    it('shows locating and its problems in the dropdown', async () => {
      const found = deferred<Place>()
      vi.mocked(findMyPlace).mockReturnValue(found.promise)
      renderInput({ variant: 'search', error: 'not shown here' })
      expect(screen.queryByText('not shown here')).not.toBeInTheDocument()

      const locate = screen.getByRole('button', { name: 'Use my current location for Leaving from' })
      await user.click(locate)
      expect(screen.getByRole('status')).toHaveTextContent('Finding your location…')
      expect(locate).toBeDisabled()

      await act(async () => found.reject(new Error('You seem to be outside Manitoba.')))
      expect(screen.getByRole('alert')).toHaveTextContent('You seem to be outside Manitoba.')
    })

    it('shows suggestions instead of the location notice while typing', async () => {
      vi.mocked(findMyPlace).mockRejectedValue(new Error('blocked'))
      vi.mocked(searchPlaces).mockResolvedValue([pembina])
      const input = renderInput({ variant: 'search' })
      await user.click(screen.getByRole('button', { name: 'Use my current location for Leaving from' }))
      expect(await screen.findByRole('alert')).toBeInTheDocument()

      fireEvent.change(input, { target: { value: 'Pembina' } })
      await waitForSearch()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('option')).toBeInTheDocument()
    })
  })
})
