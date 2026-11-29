import type {
  ActionFactory,
  LibraryMessage,
  ListLibraryMessagesOptions,
  PagedResponse,
} from '../types.js'
import { toFailure } from '../errors.js'
import { segment } from '../utils/index.js'
import { safeParseListLibraryMessages } from '../utils/parsers.js'
import { execute } from '../qualtrics/index.js'
import { createConnectionContext } from '../context.js'
import { withRetry } from '../retry.js'

/**
 * Lists the messages in a library and resolves to the first page.
 *
 * Standalone form of {@link Connection.listLibraryMessages}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/1d60a66b340fa-list-library-messages
 */
export const listLibraryMessages: ActionFactory<
  ListLibraryMessagesOptions,
  PagedResponse<LibraryMessage>
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async ({ libraryId, category, offset, ...request }) =>
    withRetry(connectionOptions.retry, request.signal, async () => {
      try {
        const qs = new URLSearchParams()
        if (category) qs.append('category', category)
        if (offset) qs.append('offset', offset.toString())
        const route = `/API/v3/libraries/${segment(libraryId)}/messages`
        const response = await execute({
          connectionOptions,
          context,
          request,
          route: qs.size > 0 ? `${route}?${qs.toString()}` : route,
        })
        return safeParseListLibraryMessages(response)
      } catch (error) {
        return toFailure('listLibraryMessages', error)
      }
    })
