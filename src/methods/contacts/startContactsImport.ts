import type {
  ActionFactory,
  StartContactsImportOptions,
  StartContactsImportResponse,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { segment } from '../../utils/index.js'
import { safeParseStartContactsImportResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { withWriteRetry } from '../../retry.js'

/**
 * Starts a transaction contacts import.
 *
 * This is step 1 in the contacts import process.
 * Standalone form of {@link Connection.startContactsImport}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import
 */
export const startContactsImport: ActionFactory<
  StartContactsImportOptions,
  StartContactsImportResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async ({
    directoryId,
    mailingListId,
    contacts,
    transactionMeta,
    ...request
  }) =>
    withWriteRetry(connectionOptions.retry, request.signal, async () => {
      try {
        const response = await execute({
          connectionOptions,
          context,
          request,
          route: `/API/v3/directories/${segment(directoryId)}/mailinglists/${segment(
            mailingListId
          )}/transactioncontacts`,
          body: JSON.stringify({ transactionMeta, contacts }),
        })
        return safeParseStartContactsImportResponse(response)
      } catch (error) {
        return toFailure('startContactsImport', error)
      }
    })
