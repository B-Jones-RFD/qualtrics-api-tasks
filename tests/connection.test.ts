import { describe, it, expect } from 'vitest'
import { createQualtricsConnection } from '../src/index.js'
import { validateConnectionOptions } from '../src/createConnection.js'
import type { ConnectionOptions } from '../src/types.js'

/** Runs validation and returns the TypeError message it threw. */
function messageFor(options: unknown): string {
  try {
    validateConnectionOptions(options as ConnectionOptions)
  } catch (error) {
    expect(error).toBeInstanceOf(TypeError)
    return (error as TypeError).message
  }
  throw new Error('expected validateConnectionOptions to throw')
}

const oauth = { clientId: 'id', clientSecret: 'secret', scope: 'manage:all' }

describe('createQualtricsConnection', () => {
  it('binds every action without performing I/O', () => {
    const connection = createQualtricsConnection({ datacenterId: 'ca1' })
    expect(typeof connection.testConnection).toBe('function')
    expect(typeof connection.exportResponses).toBe('function')
    expect(typeof connection.getSurvey).toBe('function')
    expect(typeof connection.exportResponsesFile).toBe('function')
    expect(typeof connection.importContactsInBatches).toBe('function')
  })

  it('rejects malformed options', () => {
    expect(() => validateConnectionOptions({ datacenterId: '' })).toThrow(
      TypeError
    )
    expect(() =>
      validateConnectionOptions({ datacenterId: 'https://ca1.qualtrics.com' })
    ).toThrow(/datacenter id/)
    expect(() =>
      validateConnectionOptions({ datacenterId: 'ca1', timeout: -1 })
    ).toThrow(/timeout/)
    expect(() =>
      validateConnectionOptions({ datacenterId: 'ca1', timeout: 1000 })
    ).not.toThrow()
  })
})

describe('validateConnectionOptions messages', () => {
  it('names datacenterId and the value it got', () => {
    expect(messageFor({ datacenterId: '' })).toBe(
      "ConnectionOptions.datacenterId must be a non-empty string (got '')"
    )
    expect(messageFor({ datacenterId: 42 })).toBe(
      'ConnectionOptions.datacenterId must be a non-empty string (got 42)'
    )
    expect(messageFor({ datacenterId: 'ca1.qualtrics.com' })).toBe(
      "ConnectionOptions.datacenterId must be a datacenter id such as 'ca1' (got 'ca1.qualtrics.com')"
    )
  })

  it('names apiToken and its type without echoing the value', () => {
    const message = messageFor({ datacenterId: 'ca1', apiToken: 918273 })
    expect(message).toBe(
      'ConnectionOptions.apiToken must be a string (got number)'
    )
    expect(message).not.toContain('918273')
  })

  it('names oauth and the value it got', () => {
    expect(messageFor({ datacenterId: 'ca1', oauth: null })).toBe(
      'ConnectionOptions.oauth must be an object (got null)'
    )
    expect(messageFor({ datacenterId: 'ca1', oauth: 'creds' })).toBe(
      "ConnectionOptions.oauth must be an object (got 'creds')"
    )
  })

  it('names oauth credentials by type only', () => {
    const clientId = messageFor({
      datacenterId: 'ca1',
      oauth: { ...oauth, clientId: 556677 },
    })
    expect(clientId).toBe(
      'ConnectionOptions.oauth.clientId must be a non-empty string (got number)'
    )
    expect(clientId).not.toContain('556677')

    const clientSecret = messageFor({
      datacenterId: 'ca1',
      oauth: { ...oauth, clientSecret: 314159 },
    })
    expect(clientSecret).toBe(
      'ConnectionOptions.oauth.clientSecret must be a non-empty string (got number)'
    )
    expect(clientSecret).not.toContain('314159')

    expect(
      messageFor({ datacenterId: 'ca1', oauth: { ...oauth, clientSecret: '' } })
    ).toBe(
      'ConnectionOptions.oauth.clientSecret must be a non-empty string (got string)'
    )
  })

  it('names oauth.scope and the value it got', () => {
    expect(
      messageFor({ datacenterId: 'ca1', oauth: { ...oauth, scope: '' } })
    ).toBe("ConnectionOptions.oauth.scope must be a non-empty string (got '')")
  })

  it('names retry and the value it got', () => {
    expect(messageFor({ datacenterId: 'ca1', retry: 3 })).toBe(
      'ConnectionOptions.retry must be an object (got 3)'
    )
    expect(
      messageFor({ datacenterId: 'ca1', retry: { retryOn: 'always' } })
    ).toBe("ConnectionOptions.retry.retryOn must be a function (got 'always')")
  })

  it('names retry.retryRateLimitedWrites and the value it got', () => {
    expect(
      messageFor({
        datacenterId: 'ca1',
        retry: { retryRateLimitedWrites: 'yes' },
      })
    ).toBe(
      "ConnectionOptions.retry.retryRateLimitedWrites must be a boolean (got 'yes')"
    )
  })

  it('names each retry number and the number it got', () => {
    expect(messageFor({ datacenterId: 'ca1', retry: { retries: -1 } })).toBe(
      'ConnectionOptions.retry.retries must be a finite non-negative number (got -1)'
    )
    expect(
      messageFor({ datacenterId: 'ca1', retry: { baseDelayMs: '100' } })
    ).toBe(
      "ConnectionOptions.retry.baseDelayMs must be a finite non-negative number (got '100')"
    )
    expect(messageFor({ datacenterId: 'ca1', retry: { maxDelayMs: -5 } })).toBe(
      'ConnectionOptions.retry.maxDelayMs must be a finite non-negative number (got -5)'
    )
  })

  it('rejects NaN and Infinity for the retry numbers', () => {
    expect(
      messageFor({ datacenterId: 'ca1', retry: { retries: Infinity } })
    ).toBe(
      'ConnectionOptions.retry.retries must be a finite non-negative number (got Infinity)'
    )
    expect(
      messageFor({ datacenterId: 'ca1', retry: { baseDelayMs: NaN } })
    ).toBe(
      'ConnectionOptions.retry.baseDelayMs must be a finite non-negative number (got NaN)'
    )
    expect(() =>
      validateConnectionOptions({
        datacenterId: 'ca1',
        retry: { retries: 3, baseDelayMs: 0, maxDelayMs: 1000 },
      })
    ).not.toThrow()
  })

  it('names timeout and the value it got', () => {
    expect(messageFor({ datacenterId: 'ca1', timeout: 0 })).toBe(
      'ConnectionOptions.timeout must be a positive integer of milliseconds (got 0)'
    )
    expect(messageFor({ datacenterId: 'ca1', timeout: 1.5 })).toBe(
      'ConnectionOptions.timeout must be a positive integer of milliseconds (got 1.5)'
    )
    expect(messageFor({ datacenterId: 'ca1', timeout: 2_147_483_648 })).toBe(
      'ConnectionOptions.timeout must be at most 2147483647 milliseconds (got 2147483648)'
    )
    expect(() =>
      validateConnectionOptions({ datacenterId: 'ca1', timeout: 2_147_483_647 })
    ).not.toThrow()
    expect(messageFor({ datacenterId: 'ca1', timeout: Infinity })).toBe(
      'ConnectionOptions.timeout must be a positive integer of milliseconds (got Infinity)'
    )
  })

  it('names a retry delay longer than setTimeout can wait', () => {
    expect(
      messageFor({ datacenterId: 'ca1', retry: { baseDelayMs: 2_147_483_648 } })
    ).toBe(
      'ConnectionOptions.retry.baseDelayMs must be at most 2147483647 milliseconds (got 2147483648)'
    )
    expect(
      messageFor({ datacenterId: 'ca1', retry: { maxDelayMs: 2_147_483_648 } })
    ).toBe(
      'ConnectionOptions.retry.maxDelayMs must be at most 2147483647 milliseconds (got 2147483648)'
    )
    expect(() =>
      validateConnectionOptions({
        datacenterId: 'ca1',
        retry: { retries: 2_147_483_648, maxDelayMs: 2_147_483_647 },
      })
    ).not.toThrow()
  })
})
