import { describe, it, expect } from 'vitest'
import {
  InvalidRequestError,
  checkCallOptions,
  refuse,
} from '../src/methods/callOptions.js'

/** The message `checkCallOptions` refuses `input` with. */
function refusal(input: unknown): string {
  try {
    checkCallOptions(input)
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidRequestError)
    return (error as Error).message
  }
  throw new Error('expected the options to be refused')
}

describe('checkCallOptions', () => {
  it('treats null and undefined as no options', () => {
    expect(checkCallOptions(null)).toStrictEqual({ request: {}, given: {} })
    expect(checkCallOptions(undefined)).toStrictEqual({
      request: {},
      given: {},
    })
  })

  it('passes on only the request options it checked', () => {
    const signal = new AbortController().signal
    const input = {
      surveyId: 'SV_1',
      bearerToken: 'tok',
      timeout: 5000,
      signal,
    }
    const { request, given } = checkCallOptions(input)
    expect(request).toStrictEqual({ bearerToken: 'tok', timeout: 5000, signal })
    expect(given).toBe(input)
  })

  it('leaves out request options that were not given', () => {
    expect(checkCallOptions({ surveyId: 'SV_1' }).request).toStrictEqual({})
  })

  it('refuses options that are not an object', () => {
    expect(refusal('SV_1')).toBe('options must be an object (got string)')
    expect(refusal(42)).toBe('options must be an object (got number)')
    expect(refusal([])).toBe('options must be an object (got an array)')
  })

  it('refuses a timeout that is not a positive integer', () => {
    expect(refusal({ timeout: 0 })).toBe(
      'timeout must be a positive integer of milliseconds (got 0)'
    )
    expect(refusal({ timeout: 1.5 })).toBe(
      'timeout must be a positive integer of milliseconds (got 1.5)'
    )
    expect(refusal({ timeout: -1 })).toBe(
      'timeout must be a positive integer of milliseconds (got -1)'
    )
    expect(refusal({ timeout: '100' })).toBe(
      "timeout must be a positive integer of milliseconds (got '100')"
    )
    expect(refusal({ timeout: Infinity })).toBe(
      'timeout must be a positive integer of milliseconds (got Infinity)'
    )
  })

  it('refuses a timeout longer than setTimeout can wait', () => {
    expect(refusal({ timeout: 2_147_483_648 })).toBe(
      'timeout must be at most 2147483647 milliseconds (got 2147483648)'
    )
    expect(checkCallOptions({ timeout: 2_147_483_647 }).request).toStrictEqual({
      timeout: 2_147_483_647,
    })
  })

  it('refuses a signal that is not an AbortSignal', () => {
    expect(refusal({ signal: {} })).toBe(
      'signal must be an AbortSignal (got object)'
    )
    expect(refusal({ signal: null })).toBe(
      'signal must be an AbortSignal (got null)'
    )
  })

  it('refuses an empty or non-string bearerToken without echoing it', () => {
    expect(refusal({ bearerToken: '' })).toBe(
      'bearerToken must be a non-empty string (got an empty string)'
    )
    expect(refusal({ bearerToken: 12345 })).toBe(
      'bearerToken must be a non-empty string (got number)'
    )
  })
})

describe('refuse', () => {
  it('summarises a long string rather than echoing it', () => {
    expect(() => refuse('name', 'short', 'x'.repeat(41))).toThrow(
      'name must be short (got a 41-character string)'
    )
  })

  it('shows a short string in quotes', () => {
    expect(() => refuse('name', 'short', 'abc')).toThrow(
      "name must be short (got 'abc')"
    )
  })
})
