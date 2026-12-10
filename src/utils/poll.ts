import type { PollOptions } from '../types.js'
import { MAX_TIMEOUT_MS, refuse } from '../methods/callOptions.js'

/** Once a second: Qualtrics jobs usually finish in seconds, so a short interval returns soon after they do. */
export const DEFAULT_POLL_INTERVAL_MS = 1000
/** 300 checks at the default interval is five minutes: room for large exports, which take minutes. */
export const DEFAULT_POLL_MAX_ATTEMPTS = 300

/**
 * Applies defaults to caller-supplied {@link PollOptions}.
 * @throws {InvalidRequestError} When `intervalMs` is longer than `setTimeout` can wait.
 */
export function resolvePoll(options: PollOptions | undefined): {
  intervalMs: number
  maxAttempts: number
} {
  const intervalMs = options?.intervalMs ?? DEFAULT_POLL_INTERVAL_MS
  const maxAttempts = options?.maxAttempts ?? DEFAULT_POLL_MAX_ATTEMPTS
  if (intervalMs > MAX_TIMEOUT_MS)
    refuse(
      'poll.intervalMs',
      `at most ${MAX_TIMEOUT_MS} milliseconds`,
      intervalMs
    )
  return {
    intervalMs:
      Number.isFinite(intervalMs) && intervalMs >= 0
        ? intervalMs
        : DEFAULT_POLL_INTERVAL_MS,
    maxAttempts:
      Number.isFinite(maxAttempts) && maxAttempts >= 1
        ? Math.floor(maxAttempts)
        : DEFAULT_POLL_MAX_ATTEMPTS,
  }
}

type PollProps<TResult> = {
  /** Performs one attempt. */
  fn: () => Promise<TResult>
  /**
   * Returns `true` when polling should stop and `result` be returned — i.e.
   * the job finished, or the attempt produced something that is pointless to
   * retry (a failed `Result`, a terminal job status).
   */
  validate: (result: TResult) => boolean
  /** Delay between attempts, in milliseconds. */
  intervalMs: number
  /** Upper bound on attempts; the last result is returned when it is reached. */
  maxAttempts: number
  /** Ends the wait between attempts early; polling then stops. */
  signal?: AbortSignal
}

/** Waits `ms`, or less when `signal` aborts first. */
function wait(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve()
    const timer = setTimeout(done, ms)
    function done() {
      signal?.removeEventListener('abort', done)
      clearTimeout(timer)
      resolve()
    }
    signal?.addEventListener('abort', done, { once: true })
  })
}

/**
 * Calls `fn` until `validate` accepts its result or `maxAttempts` is reached,
 * waiting `intervalMs` between attempts. An aborted `signal` ends the wait at
 * once and polling stops without calling `fn` again. Resolves with the last
 * result in every case, so the caller can inspect it (and check `signal`);
 * rejects only if `fn` throws.
 */
export async function poll<TResult>({
  fn,
  validate,
  intervalMs,
  maxAttempts,
  signal,
}: PollProps<TResult>): Promise<TResult> {
  const attempts = Math.max(1, maxAttempts)
  let result = await fn()
  for (let attempt = 1; attempt < attempts && !validate(result); attempt++) {
    await wait(intervalMs, signal)
    if (signal?.aborted) break
    result = await fn()
  }
  return result
}
