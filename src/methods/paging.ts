import type {
  ActionFactory,
  ConnectionContext,
  ConnectionOptions,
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
import { inAction, success } from '../utils/index.js'
import { execute } from '../qualtrics/index.js'
import {
  safeParseListDistributions,
  safeParseListLibraryMessages,
} from '../utils/parsers.js'
import { listDistributions } from './distributions/listDistributions.js'
import { listLibraryMessages } from './listLibraryMessages.js'
import {
  type CheckedCall,
  InvalidRequestError,
  checkCallOptions,
  refuse,
  text,
} from './callOptions.js'

type PageParser<T> = (response: unknown) => Result<PagedResponse<T>>

/**
 * Fetches the page a previous result's `nextPage` points at. A relative
 * link is resolved against the connection's URL. The result must be an
 * https URL on the connection's own datacenter host, without user info;
 * anything else fails with `INVALID_REQUEST` without a request being made.
 */
function nextPageFactory<T>(
  action: string,
  parse: PageParser<T>
): ActionFactory<GetNextPageOptions, PagedResponse<T>> {
  return (
      connectionOptions,
      context = createConnectionContext(connectionOptions)
    ) =>
    async (options) => {
      try {
        const { request, given } = checkCallOptions(options)
        const nextPage = text(given, 'nextPage')
        // A relative link is resolved against the connection's own URL, then
        // checked like an absolute one.
        const origin = `https://${connectionOptions.datacenterId}.qualtrics.com`
        let url: URL
        try {
          url = new URL(nextPage, origin)
        } catch {
          refuse('nextPage', 'a URL', nextPage)
        }
        if (url.origin.toLowerCase() !== origin.toLowerCase())
          throw new InvalidRequestError(
            `refusing to follow nextPage on '${url.origin}'; expected '${origin}'`
          )
        if (url.username !== '' || url.password !== '')
          throw new InvalidRequestError(
            'refusing to follow a nextPage that carries user info'
          )
        return await withRetry(
          connectionOptions.retry,
          request.signal,
          async () => {
            try {
              const response = await execute({
                connectionOptions,
                context,
                request,
                route: url.pathname + url.search,
              })
              return inAction(action, parse(response))
            } catch (error) {
              return toFailure(action, error)
            }
          }
        )
      } catch (error) {
        return toFailure(action, error)
      }
    }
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

/**
 * Checks a paged list's options, then iterates its pages. Bad options are
 * yielded as one `INVALID_REQUEST` failure named for `action`, so iterating
 * never throws.
 */
async function* checkedPages<TOptions, T>(
  action: string,
  input: unknown,
  id: string,
  first: (options: TOptions) => Promise<Result<PagedResponse<T>>>,
  next: (options: GetNextPageOptions) => Promise<Result<PagedResponse<T>>>
): AsyncGenerator<Result<PagedResponse<T>>, void, undefined> {
  let checked: CheckedCall
  try {
    checked = checkCallOptions(input)
    text(checked.given, id)
    const { maxPages } = checked.given
    if (
      maxPages !== undefined &&
      maxPages !== Infinity &&
      !(
        typeof maxPages === 'number' &&
        Number.isInteger(maxPages) &&
        maxPages >= 0
      )
    )
      refuse('maxPages', 'a non-negative integer or Infinity', maxPages)
  } catch (error) {
    yield toFailure(action, error)
    return
  }
  const { request, given } = checked
  const { maxPages, ...listOptions } = given as ListAllOptions<RequestOptions>
  yield* iteratePages(
    () => first({ ...listOptions, ...request } as TOptions),
    (nextPage) => next({ nextPage, ...request }),
    maxPages
  )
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
  (options) =>
    distributionPages(
      'iterateDistributions',
      connectionOptions,
      context,
      options
    )

function distributionPages(
  action: string,
  connectionOptions: ConnectionOptions,
  context: ConnectionContext,
  options: unknown
) {
  return checkedPages(
    action,
    options,
    'surveyId',
    listDistributions(connectionOptions, context),
    getNextDistributionsPage(connectionOptions, context)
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
      distributionPages(
        'listAllDistributions',
        connectionOptions,
        context,
        options
      )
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
  (options) =>
    libraryMessagePages(
      'iterateLibraryMessages',
      connectionOptions,
      context,
      options
    )

function libraryMessagePages(
  action: string,
  connectionOptions: ConnectionOptions,
  context: ConnectionContext,
  options: unknown
) {
  return checkedPages(
    action,
    options,
    'libraryId',
    listLibraryMessages(connectionOptions, context),
    getNextLibraryMessagesPage(connectionOptions, context)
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
      libraryMessagePages(
        'listAllLibraryMessages',
        connectionOptions,
        context,
        options
      )
    )
