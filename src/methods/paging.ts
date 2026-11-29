import type {
  ActionFactory,
  Distribution,
  GetNextPageOptions,
  LibraryMessage,
  ListAllOptions,
  ListDistributionsOptions,
  ListLibraryMessagesOptions,
  PagedIterator,
  PagedResponse,
  RequestOptions,
  Result,
} from '../types.js'
import { toFailure } from '../errors.js'
import { withRetry } from '../retry.js'
import { createConnectionContext } from '../context.js'
import { failure, success } from '../utils/index.js'
import { execute } from '../qualtrics/index.js'
import {
  safeParseListDistributions,
  safeParseListLibraryMessages,
} from '../utils/parsers.js'
import { listDistributions } from './distributions/listDistributions.js'
import { listLibraryMessages } from './listLibraryMessages.js'

type PageParser<T> = (response: unknown) => Result<PagedResponse<T>>

/**
 * Fetches the page a previous result's `nextPage` points at. The link must
 * be on the connection's own datacenter host; anything else fails with
 * `UNKNOWN` without a request being made.
 */
function nextPageFactory<T>(
  action: string,
  parse: PageParser<T>
): ActionFactory<GetNextPageOptions, PagedResponse<T>> {
  return (
      connectionOptions,
      context = createConnectionContext(connectionOptions)
    ) =>
    ({ nextPage, ...request }) =>
      withRetry(connectionOptions.retry, request.signal, async () => {
        try {
          let url: URL
          try {
            url = new URL(nextPage)
          } catch {
            return failure(
              `Error in ${action}: nextPage is not a URL (got '${nextPage}')`,
              'UNKNOWN'
            )
          }
          const host = `${connectionOptions.datacenterId}.qualtrics.com`
          if (url.protocol !== 'https:' || url.host.toLowerCase() !== host)
            return failure(
              `Error in ${action}: refusing to follow nextPage on '${url.host}'; expected '${host}'`,
              'UNKNOWN'
            )
          const response = await execute({
            connectionOptions,
            context,
            request,
            route: url.pathname + url.search,
          })
          return parse(response)
        } catch (error) {
          return toFailure(action, error)
        }
      })
}

async function* iteratePages<T>(
  first: () => Promise<Result<PagedResponse<T>>>,
  next: (nextPage: string) => Promise<Result<PagedResponse<T>>>,
  maxPages: number | undefined
): AsyncGenerator<Result<PagedResponse<T>>, void, undefined> {
  const limit = maxPages === undefined ? Infinity : Math.max(0, maxPages)
  if (limit === 0) return
  let page = await first()
  yield page
  let count = 1
  while (page.success && page.data.nextPage && count < limit) {
    page = await next(page.data.nextPage)
    yield page
    count++
  }
}

async function collectPages<T>(
  action: string,
  pages: AsyncGenerator<Result<PagedResponse<T>>, void, undefined>
): Promise<Result<T[]>> {
  const items: T[] = []
  let pageNumber = 0
  for await (const page of pages) {
    pageNumber++
    if (!page.success)
      return pageNumber === 1
        ? page
        : {
            ...page,
            error: `Error in ${action}: page ${pageNumber} failed after ${items.length} items: ${page.error}`,
          }
    items.push(...page.data.elements)
  }
  return success(items)
}

// ---------------------------------------------------------------------------
// Distributions
// ---------------------------------------------------------------------------

/**
 * Fetches the distributions page a previous result's `nextPage` points at.
 *
 * Follows the `nextPage` link from {@link listDistributions}.
 * Standalone form of {@link Connection.getNextDistributionsPage}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/234bb6b16cf6d-list-distributions
 */
export const getNextDistributionsPage = nextPageFactory<Distribution>(
  'getNextDistributionsPage',
  safeParseListDistributions
)

/**
 * Iterates the distributions list one page at a time.
 *
 * Yields one {@link PagedResponse} result per request until Qualtrics reports
 * no more pages, `maxPages` is reached, or a page fails (the failure is
 * yielded, then iteration ends). Never throws.
 * Standalone form of {@link Connection.iterateDistributions}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/234bb6b16cf6d-list-distributions
 */
export const iterateDistributions: (
  ...args: Parameters<typeof listDistributions>
) => PagedIterator<ListDistributionsOptions, Distribution> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  ({ maxPages, ...options }) => {
    const first = listDistributions(connectionOptions, context)
    const next = getNextDistributionsPage(connectionOptions, context)
    const request: RequestOptions = {
      bearerToken: options.bearerToken,
      timeout: options.timeout,
      signal: options.signal,
    }
    return iteratePages(
      () => first(options),
      (nextPage) => next({ nextPage, ...request }),
      maxPages
    )
  }

/**
 * Collects every page from {@link listDistributions} into one array.
 *
 * A failed page fails the whole call.
 * Standalone form of {@link Connection.listAllDistributions}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/234bb6b16cf6d-list-distributions
 */
export const listAllDistributions: ActionFactory<
  ListAllOptions<ListDistributionsOptions>,
  Distribution[]
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  (options) =>
    collectPages(
      'listAllDistributions',
      iterateDistributions(connectionOptions, context)(options)
    )

// ---------------------------------------------------------------------------
// Library messages
// ---------------------------------------------------------------------------

/**
 * Fetches the library messages page a previous result's `nextPage` points at.
 *
 * Follows the `nextPage` link from {@link listLibraryMessages}.
 * Standalone form of {@link Connection.getNextLibraryMessagesPage}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/1d60a66b340fa-list-library-messages
 */
export const getNextLibraryMessagesPage = nextPageFactory<LibraryMessage>(
  'getNextLibraryMessagesPage',
  safeParseListLibraryMessages
)

/**
 * Iterates a library's messages one page at a time.
 *
 * Yields one {@link PagedResponse} result per request until Qualtrics reports
 * no more pages, `maxPages` is reached, or a page fails. Never throws.
 * Standalone form of {@link Connection.iterateLibraryMessages}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/1d60a66b340fa-list-library-messages
 */
export const iterateLibraryMessages: (
  ...args: Parameters<typeof listLibraryMessages>
) => PagedIterator<ListLibraryMessagesOptions, LibraryMessage> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  ({ maxPages, ...options }) => {
    const first = listLibraryMessages(connectionOptions, context)
    const next = getNextLibraryMessagesPage(connectionOptions, context)
    const request: RequestOptions = {
      bearerToken: options.bearerToken,
      timeout: options.timeout,
      signal: options.signal,
    }
    return iteratePages(
      () => first(options),
      (nextPage) => next({ nextPage, ...request }),
      maxPages
    )
  }

/**
 * Collects every page from {@link listLibraryMessages} into one array.
 *
 * A failed page fails the whole call.
 * Standalone form of {@link Connection.listAllLibraryMessages}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/1d60a66b340fa-list-library-messages
 */
export const listAllLibraryMessages: ActionFactory<
  ListAllOptions<ListLibraryMessagesOptions>,
  LibraryMessage[]
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  (options) =>
    collectPages(
      'listAllLibraryMessages',
      iterateLibraryMessages(connectionOptions, context)(options)
    )
