import type { ActionFactory, CreateMailingListOptions } from '../types.js'
import { toFailure } from '../errors.js'
import { inAction, segment } from '../utils/index.js'
import { safeParseCreateMailingListResponse } from '../utils/parsers.js'
import { execute } from '../qualtrics/index.js'
import { createConnectionContext } from '../context.js'
import { checkCallOptions, text } from './callOptions.js'
import { withWriteRetry } from '../retry.js'

/**
 * Creates a mailing list in a directory and resolves to its id.
 *
 * Standalone form of {@link Connection.createMailingList}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/3f633e4cea6cd-create-mailing-list
 */
export const createMailingList: ActionFactory<
  CreateMailingListOptions,
  string
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const directoryId = text(given, 'directoryId')
      const {
        name,
        ownerId,
        prioritizeListMetadata = false,
      } = given as Partial<CreateMailingListOptions>
      return await withWriteRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/directories/${segment(directoryId)}/mailinglists`,
              body: JSON.stringify({ name, ownerId, prioritizeListMetadata }),
            })
            return inAction(
              'createMailingList',
              safeParseCreateMailingListResponse(response)
            )
          } catch (error) {
            return toFailure('createMailingList', error)
          }
        }
      )
    } catch (error) {
      return toFailure('createMailingList', error)
    }
  }
