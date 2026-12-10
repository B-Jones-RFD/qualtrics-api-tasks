import type {
  ActionFactory,
  ContactsImportStatusResponse,
  GetContactsImportStatusOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction, segment } from '../../utils/index.js'
import { safeParseContactsImportStatus } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { withRetry } from '../../retry.js'

/**
 * Resolves to the current status of a transaction contacts import.
 *
 * This is step 2 in the contacts import process.
 * Standalone form of {@link Connection.getContactsImportStatus}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/c5d22705b1d45-get-transaction-contacts-import-status
 */
export const getContactsImportStatus: ActionFactory<
  GetContactsImportStatusOptions,
  ContactsImportStatusResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const directoryId = text(given, 'directoryId')
      const importId = text(given, 'importId')
      const mailingListId = text(given, 'mailingListId')
      return await withRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/directories/${segment(directoryId)}/mailinglists/${segment(
                mailingListId
              )}/transactioncontacts/${segment(importId)}`,
            })
            return inAction(
              'getContactsImportStatus',
              safeParseContactsImportStatus(response)
            )
          } catch (error) {
            return toFailure('getContactsImportStatus', error)
          }
        }
      )
    } catch (error) {
      return toFailure('getContactsImportStatus', error)
    }
  }
