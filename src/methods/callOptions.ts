import type { RequestOptions } from '../types.js'

/**
 * A call refused before anything was sent. Thrown by the checks below inside
 * an action's `try`; `toFailure` turns it into an `INVALID_REQUEST` failure.
 * Internal.
 */
export class InvalidRequestError extends Error {
  readonly name = 'InvalidRequestError'
}

/** A per-call input, checked. Internal. */
export type CheckedCall = {
  /**
   * Only `bearerToken`, `timeout` and `signal`, so nothing else the caller
   * passed reaches the transport or retry.
   */
  request: RequestOptions
  /** The caller's options, for the action to read its own parameters from. */
  given: Record<string, unknown>
}

/**
 * The longest wait `setTimeout` honours (2^31 − 1 ms, about 24.8 days); a
 * longer one fires after about 1 ms, so a timeout above it is refused.
 */
export const MAX_TIMEOUT_MS = 2_147_483_647

// Longer strings are summarised, so a message never carries a pasted secret
// or a whole document.
const SHOWN_MAX = 40

/** Describes a bad value for a message without echoing long or secret text. */
function shown(value: unknown): string {
  if (typeof value === 'string')
    return value.length > SHOWN_MAX
      ? `a ${value.length}-character string`
      : `'${value}'`
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'an array'
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  return typeof value
}

/**
 * Refuses a call, naming the option, what it must be and what it got.
 * @throws {InvalidRequestError} Always.
 */
export function refuse(name: string, wanted: string, value: unknown): never {
  throw new InvalidRequestError(
    `${name} must be ${wanted} (got ${shown(value)})`
  )
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Checks the options every action takes. `null` and `undefined` are no
 * options. `timeout` must be a positive integer, because zero would turn the
 * timeout off, and at most {@link MAX_TIMEOUT_MS}; `signal` must be an
 * `AbortSignal`; `bearerToken` must be a non-empty string, and only its type
 * is ever named in a message.
 *
 * @throws {InvalidRequestError} When a value is malformed.
 */
export function checkCallOptions(input: unknown): CheckedCall {
  if (input === null || input === undefined) return { request: {}, given: {} }
  // Only the type: a caller who passes a token where the options go must not
  // find it in the failure's message.
  if (!isPlainObject(input))
    throw new InvalidRequestError(
      `options must be an object (got ${Array.isArray(input) ? 'an array' : typeof input})`
    )
  const { bearerToken, timeout, signal } = input
  const request: RequestOptions = {}
  if (bearerToken !== undefined)
    request.bearerToken = credential(input, 'bearerToken')
  if (timeout !== undefined) {
    if (
      typeof timeout !== 'number' ||
      !Number.isInteger(timeout) ||
      timeout <= 0
    )
      refuse('timeout', 'a positive integer of milliseconds', timeout)
    if (timeout > MAX_TIMEOUT_MS)
      refuse('timeout', `at most ${MAX_TIMEOUT_MS} milliseconds`, timeout)
    request.timeout = timeout
  }
  if (signal !== undefined) {
    if (!(signal instanceof AbortSignal))
      refuse('signal', 'an AbortSignal', signal)
    request.signal = signal
  }
  return { request, given: input }
}

/**
 * Reads a required credential (`bearerToken`, `clientSecret`, …): a non-empty
 * string, or the call is refused naming it. The message gives only the
 * value's type, so a secret is never shown.
 *
 * @throws {InvalidRequestError} When the value is missing or not a non-empty string.
 */
export function credential(
  given: Record<string, unknown>,
  name: string
): string {
  const value = given[name]
  if (typeof value === 'string' && value.length > 0) return value
  const got =
    typeof value === 'string'
      ? 'an empty string'
      : value === null
        ? 'null'
        : typeof value
  throw new InvalidRequestError(
    `${name} must be a non-empty string (got ${got})`
  )
}

/**
 * Reads a required id (`surveyId`, `directoryId`, …) from the caller's
 * options: a non-empty string, or the call is refused naming it.
 *
 * @throws {InvalidRequestError} When the value is missing or not a non-empty string.
 */
export function text(given: Record<string, unknown>, name: string): string {
  const value = given[name]
  if (typeof value !== 'string' || value.length === 0)
    refuse(name, 'a non-empty string', value)
  return value
}
