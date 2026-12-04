import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Reveal } from './Reveal'

// Unlike the one in setup.ts, this observer lets the test say when the element scrolls into view.
const observers: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit; disconnect: () => void }[] = []

class FiringObserver {
  disconnect = vi.fn()
  callback: IntersectionObserverCallback
  options?: IntersectionObserverInit
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.options = options
    observers.push(this)
  }
  observe() {}
  unobserve() {}
  takeRecords() {
    return []
  }
}

function scroll(isIntersecting: boolean) {
  const observer = observers[0]
  act(() => observer.callback([{ isIntersecting } as IntersectionObserverEntry], observer as unknown as IntersectionObserver))
}

beforeEach(() => {
  observers.length = 0
  vi.stubGlobal('IntersectionObserver', FiringObserver)
})

describe('Reveal', () => {
  it('shows its content once it scrolls into view', () => {
    render(
      <Reveal delay={200} className="mt-4">
        <p>Hello</p>
      </Reveal>,
    )
    const wrapper = screen.getByText('Hello').parentElement!
    expect(wrapper).toHaveClass('opacity-0', 'mt-4')
    expect(wrapper).toHaveStyle({ transitionDelay: '200ms' })
    expect(observers[0].options).toEqual({ threshold: 0.15, rootMargin: '0px 0px -40px 0px' })

    scroll(false)
    expect(wrapper).toHaveClass('opacity-0')
    expect(observers[0].disconnect).not.toHaveBeenCalled()

    scroll(true)
    expect(wrapper).toHaveClass('opacity-100')
    expect(wrapper).not.toHaveClass('opacity-0')
    // Shown once, then it stops watching.
    expect(observers[0].disconnect).toHaveBeenCalled()
  })

  it('stops watching when removed', () => {
    const { unmount } = render(<Reveal>Hello</Reveal>)
    unmount()
    expect(observers[0].disconnect).toHaveBeenCalled()
  })
})
