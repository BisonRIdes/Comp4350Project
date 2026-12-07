import { describe, expect, it } from 'vitest'
import { emailUsername, getToken, getUser, logout, passwordProblem, saveSession, type CurrentUser } from './auth'

const user: CurrentUser = { id: 'u1', username: 'bison', email: 'bison@myumanitoba.ca', is_driver: true }

describe('emailUsername', () => {
  it('keeps only the part before the @', () => {
    expect(emailUsername('bison@myumanitoba.ca')).toBe('bison')
  })

  it('removes spaces', () => {
    expect(emailUsername(' bi son ')).toBe('bison')
  })

  it('leaves a plain username alone', () => {
    expect(emailUsername('bison')).toBe('bison')
  })
})

describe('passwordProblem', () => {
  it('asks for more characters first', () => {
    expect(passwordProblem('Ab1!')).toBe('Use at least 8 characters.')
  })

  it('lists every missing kind of character', () => {
    expect(passwordProblem('abcdefgh')).toBe('Add an uppercase letter, a number, a symbol.')
  })

  it('names a single missing kind', () => {
    expect(passwordProblem('Abcdefg1')).toBe('Add a symbol.')
  })

  it('accepts a strong password', () => {
    expect(passwordProblem('NewPass1!')).toBeUndefined()
  })
})

describe('session', () => {
  it('saves and reads back the token and user', () => {
    saveSession('abc', user)
    expect(getToken()).toBe('abc')
    expect(getUser()).toEqual(user)
  })

  it('only stores the user fields it needs', () => {
    saveSession('abc', { ...user, extra: 'ignored' } as CurrentUser)
    expect(getUser()).toEqual(user)
  })

  it('treats a saved user without a token as signed out', () => {
    localStorage.setItem('currentUser', JSON.stringify(user))
    expect(getUser()).toBeNull()
  })

  it('returns null when the saved user is broken JSON', () => {
    localStorage.setItem('token', 'abc')
    localStorage.setItem('currentUser', '{not json')
    expect(getUser()).toBeNull()
  })

  it('logout clears the token and user', () => {
    saveSession('abc', user)
    logout()
    expect(getToken()).toBeNull()
    expect(getUser()).toBeNull()
  })
})