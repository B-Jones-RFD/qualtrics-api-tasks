import type {
  ActionFactory,
  ContactsImportBatchesResponse,
  ImportContactsInBatchesOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, refuse, text } from '../callOptions.js'
import { importContacts } from './importContacts.js'

/** Qualtrics accepts at most 10 000 contacts in one transaction-contacts import. */
const MAX_BATCH_SIZE = 10_000

/** Drops a failure message's own `Error in <action>: ` prefix. */
const withoutPrefix = (error: string) => error.replace(/^Error in [^:]+: /, '')

/**
 * Imports any number of contacts as one Qualtrics import per batch, run in
 * order, and resolves to every batch's final status and the totals.
 *
 * Each batch is a full {@link importContacts}: started, then polled until it
 * completes, before the next batch starts. The first failed batch ends the
 * run and is returned with its batch number in `error` (`batch 2 of 3`);
 * later batches are not started, and earlier batches stay imported in
 * Qualtrics. An empty `contacts` resolves to zero counts without a request.
 * A `batchSize` that is not an integer from 1 to 10 000 is refused with
 * `INVALID_REQUEST` before any request.
 * Standalone form of {@link Connection.importContactsInBatches}, which
 * documents the options and result in full.
 * @see https://api.qualtrics.com/bab13356ac724-create-transaction-contacts-import
 */
export const importContactsInBatches: ActionFactory<
  ImportContactsInBatchesOptions,
  ContactsImportBatchesResponse
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const directoryId = text(given, 'directoryId')
      const mailingListId = text(given, 'mailingListId')
      const {
        batchSize = MAX_BATCH_SIZE,
        contacts,
        transactionMeta,
        poll,
      } = given as ImportContactsInBatchesOptions
      if (
        !Number.isInteger(batchSize) ||
        batchSize < 1 ||
        batchSize > MAX_BATCH_SIZE
      )
        refuse('batchSize', `an integer from 1 to ${MAX_BATCH_SIZE}`, batchSize)
      const importOptions = {
        directoryId,
        mailingListId,
        transactionMeta,
        poll,
        ...request,
      }

      const batches: (typeof contacts)[] = []
      for (let start = 0; start < contacts.length; start += batchSize)
        batches.push(contacts.slice(start, start + batchSize))

      const runImport = importContacts(connectionOptions, context)
      const result: ContactsImportBatchesResponse = {
        imports: [],
        contacts: { count: { added: 0, updated: 0, failed: 0 } },
        transactions: { count: { created: 0, failed: 0 } },
        invalidEmails: [],
      }
      for (const [index, batch] of batches.entries()) {
        const imported = await runImport({ ...importOptions, contacts: batch })
        if (!imported.success)
          return {
            ...imported,
            error: `Error in importContactsInBatches: batch ${index + 1} of ${
              batches.length
            }: ${withoutPrefix(imported.error)}`,
          }
        const summary = imported.data
        result.imports.push(summary)
        result.contacts.count.added += summary.contacts.count.added
        result.contacts.count.updated += summary.contacts.count.updated
        result.contacts.count.failed += summary.contacts.count.failed
        result.transactions.count.created += summary.transactions.count.created
        result.transactions.count.failed += summary.transactions.count.failed
        result.invalidEmails.push(...summary.invalidEmails)
      }
      return { success: true, data: result }
    } catch (error) {
      return toFailure('importContactsInBatches', error)
    }
  }
