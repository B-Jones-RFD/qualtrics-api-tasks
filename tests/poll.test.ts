import { describe, it, expect, vi, afterEach } from 'vitest'
import { poll, resolvePoll } from '../src/utils/poll.js'
import { InvalidRequestError } from '../src/methods/callOptions.js'

afterEach(() => {
  vi.useRealTimers()
})

describe('poll', () => {
  it('returns the first result that validates', async () => {
    const fn = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    const result = await poll({
      fn,
      validate: (n) => n === 1,
      intervalMs: 0,
      maxAttempts: 5,
    })
    expect(result).toBe(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('waits intervalMs between attempts', async () => {
    vi.useFakeTimers()
    const fn = vi
      .fn()
      .mockResolvedValueOnce('pending')
      .mockResolvedValueOnce('done')
    const pending = poll({
      fn,
      validate: (s) => s === 'done',
      intervalMs: 1000,
      maxAttempts: 5,
    })
    await vi.advanceTimersByTimeAsync(999)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(pending).resolves.toBe('done')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('returns the last result when maxAttempts is reached', async () => {
    const fn = vi.fn().mockResolvedValue('pending')
    const result = await poll({
      fn,
      validate: () => false,
      intervalMs: 0,
      maxAttempts: 3,
    })
    expect(result).toBe('pending')
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('ends the wait as soon as the signal aborts and does not call fn again', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fn = vi.fn().mockResolvedValue('pending')
    const pending = poll({
      fn,
      validate: () => false,
      intervalMs: 60_000,
      maxAttempts: 5,
      signal: controller.signal,
    })
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    await expect(pending).resolves.toBe('pending')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('makes one attempt and no wait when the signal is already aborted', async () => {
    vi.useFakeTimers()
    const fn = vi.fn().mockResolvedValue('pending')
    const result = await poll({
      fn,
      validate: () => false,
      intervalMs: 60_000,
      maxAttempts: 5,
      signal: AbortSignal.abort(),
    })
    expect(result).toBe('pending')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rejects when fn throws', async () => {
    await expect(
      poll({
        fn: () => Promise.reject(new Error('boom')),
        validate: () => true,
        intervalMs: 0,
        maxAttempts: 3,
      })
    ).rejects.toThrow('boom')
  })
})

describe('resolvePoll', () => {
  it('refuses an interval longer than setTimeout can wait', () => {
    expect(() => resolvePoll({ intervalMs: 2_147_483_648 })).toThrow(
      new InvalidRequestError(
        'poll.intervalMs must be at most 2147483647 milliseconds (got 2147483648)'
      )
    )
    expect(resolvePoll({ intervalMs: 2_147_483_647 }).intervalMs).toBe(
      2_147_483_647
    )
  })

  it('applies defaults and rejects nonsense', () => {
    expect(resolvePoll(undefined)).toStrictEqual({
      intervalMs: 1000,
      maxAttempts: 300,
    })
    expect(resolvePoll({ intervalMs: 250, maxAttempts: 2.9 })).toStrictEqual({
      intervalMs: 250,
      maxAttempts: 2,
    })
    expect(resolvePoll({ intervalMs: -1, maxAttempts: 0 })).toStrictEqual({
      intervalMs: 1000,
      maxAttempts: 300,
    })
  })
})
