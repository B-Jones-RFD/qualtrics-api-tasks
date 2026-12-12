import type {
  ActionFactory,
  ContactsImportSummaryResponse,
  ImportContactsOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { failure, isFailedStatus } from '../../utils/index.js'
import { poll, resolvePoll } from '../../utils/poll.js'
import { startContactsImport } from './startContactsImport.js'
import { getContactsImportStatus } from './getContactsImportStatus.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'

/**
 * Imports contacts end to end and resolves to the import's final status.
 *
 * Starts the import and polls its status (once a second for up to five
 * minutes unless `poll` says otherwise) until it completes. The final status
 * carries the added/updated/failed contact counts, the transactions created
 * and failed, the invalid emails and any `errors` Qualtrics reports. The deprecated
 * summary endpoint is no longer called.
 * Standalone form of {@link Connection.importContacts}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/1ac99fba8ca5b-contact-imports
 */
export const importContacts: ActionFactory<
  ImportContactsOptions,
  ContactsImportSummaryResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const directoryId = text(given, 'directoryId')
      const mailingListId = text(given, 'mailingListId')
      const {
        contacts,
        transactionMeta,
        poll: pollOptions,
      } = given as ImportContactsOptions
      const { signal } = request
      const { intervalMs, maxAttempts } = resolvePoll(pollOptions)

      // Step 1
      const startResponse = await startContactsImport(
        connectionOptions,
        context
      )({ directoryId, mailingListId, contacts, transactionMeta, ...request })
      if (!startResponse.success) return startResponse
      const importId = startResponse.data.id

      // Step 2
      const getStatus = getContactsImportStatus(connectionOptions, context)
      const progressResponse = await poll({
        fn: () =>
          getStatus({ directoryId, importId, mailingListId, ...request }),
        validate: (res) =>
          !res.success ||
          res.data.percentComplete === 100 ||
          isFailedStatus(res.data.status),
        intervalMs,
        maxAttempts,
        signal,
      })
      if (!progressResponse.success) return progressResponse
      const status = progressResponse.data
      if (isFailedStatus(status.status))
        return failure(
          `Error in importContacts: import failed with status '${status.status}'`,
          'JOB_FAILED'
        )
      if (status.percentComplete !== 100 && signal?.aborted)
        return failure(
          'Error in importContacts: aborted while waiting for the import to finish',
          'ABORTED'
        )
      if (status.percentComplete !== 100)
        return failure(
          `Error in importContacts: import did not complete within ${
            (intervalMs * maxAttempts) / 1000
          } seconds (status '${status.status}', ${
            status.percentComplete
          }% complete)`,
          'POLL_EXHAUSTED'
        )

      return {
        success: true,
        data: { ...status, invalidEmails: status.invalidEmails ?? [] },
      }
    } catch (error) {
      return toFailure('importContacts', error)
    }
  }
