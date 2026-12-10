import type {
  ActionFactory,
  DistributionOptions,
  DistributionResult,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { createMailingList } from '../createMailingList.js'
import { importContacts } from '../contacts/importContacts.js'
import { createDistribution } from './createDistribution.js'
import { createReminder } from './createReminder.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'

/** Checked before the first request, so a missing one fails before a mailing list is created. */
const REQUIRED_IDS = [
  'directoryId',
  'libraryId',
  'distributionMessageId',
  'reminderMessageId',
  'surveyId',
] as const

/**
 * Distributes a survey end to end and resolves to every id it created.
 *
 * Creates a mailing list, imports the contacts, creates the distribution and
 * schedules a reminder. The data also carries the import's final status.
 * Standalone form of {@link Connection.distributeSurveys}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/573e3f0a94888-create-distribution
 */
export const distributeSurveys: ActionFactory<
  DistributionOptions,
  DistributionResult
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (input) => {
    try {
      const { request, given } = checkCallOptions(input)
      for (const id of REQUIRED_IDS) text(given, id)
      const options = given as DistributionOptions

      // Step 1: Create Mailing List
      const mailingList = await createMailingList(
        connectionOptions,
        context
      )({
        directoryId: options.directoryId,
        name: options.mailingListName,
        ownerId: options.ownerId,
        prioritizeListMetadata: options.prioritizeListMetadata,
        ...request,
      })
      if (!mailingList.success) return mailingList
      const mailingListId = mailingList.data

      // Step 2: Import Contacts
      const imported = await importContacts(
        connectionOptions,
        context
      )({
        directoryId: options.directoryId,
        mailingListId,
        contacts: options.contacts,
        transactionMeta: options.transactionMeta,
        poll: options.poll,
        ...request,
      })
      if (!imported.success) return imported

      // Step 3: Create Distribution
      const distribution = await createDistribution(
        connectionOptions,
        context
      )({
        libraryId: options.libraryId,
        messageId: options.distributionMessageId,
        messageText: options.distributionMessageText,
        mailingListId,
        transactionBatchId: options.transactionBatchId,
        fromEmail: options.fromEmail,
        fromName: options.fromName,
        replyToEmail: options.replyToEmail,
        subject: options.distributionSubject,
        surveyId: options.surveyId,
        expirationDate: options.expirationDate,
        type: options.type,
        embeddedData: options.embeddedData,
        sendDate: options.distributionSendDate,
        ...request,
      })
      if (!distribution.success) return distribution

      // Step 4: Create Reminder
      const reminder = await createReminder(
        connectionOptions,
        context
      )({
        distributionId: distribution.data,
        libraryId: options.libraryId,
        messageId: options.reminderMessageId,
        fromEmail: options.fromEmail,
        fromName: options.fromName,
        replyToEmail: options.replyToEmail,
        subject: options.reminderSubject,
        embeddedData: options.embeddedData,
        sendDate: options.reminderSendDate,
        ...request,
      })
      if (!reminder.success) return reminder

      return {
        success: true,
        data: {
          mailingListId,
          import: imported.data,
          distributionId: distribution.data,
          reminderId: reminder.data,
        },
      }
    } catch (error) {
      return toFailure('distributeSurveys', error)
    }
  }
