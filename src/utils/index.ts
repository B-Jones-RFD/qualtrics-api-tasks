import type { Failure, FailureCode, Result, Success } from '../types.js'

export function success<T>(data: T): Success<T> {
  return {
    success: true,
    data,
  }
}

/**
 * Builds a {@link Failure}. Defaults to code `PARSE`, which is what every
 * `safeParse*` helper reports.
 */
export function failure(error: string, code: FailureCode = 'PARSE'): Failure {
  return {
    success: false,
    error,
    code,
  }
}

/**
 * Names the action in a failure that does not name one yet, such as a
 * parser's: `Error in <action>: <message>`. Successes pass through.
 */
export function inAction<T>(action: string, result: Result<T>): Result<T> {
  return result.success
    ? result
    : { ...result, error: `Error in ${action}: ${result.error}` }
}

/** Percent-encodes one URL path segment (an id). */
export function segment(value: string): string {
  return encodeURIComponent(value)
}

/** True when a Qualtrics job status reports a terminal failure. */
export function isFailedStatus(status: unknown): boolean {
  return typeof status === 'string' && /fail|error|cancel/i.test(status)
}
