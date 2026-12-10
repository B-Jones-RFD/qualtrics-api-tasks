import type { ActionFactory, CreateReminderOptions } from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction, segment } from '../../utils/index.js'
import { safeParseCreateReminderResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { withWriteRetry } from '../../retry.js'

/**
 * Schedules a reminder for an existing distribution and resolves to its id.
 *
 * Standalone form of {@link Connection.createReminder}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/764630bb0633a-create-reminder-distribution
 */
export const createReminder: ActionFactory<CreateReminderOptions, string> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const distributionId = text(given, 'distributionId')
      const libraryId = text(given, 'libraryId')
      const messageId = text(given, 'messageId')
      const {
        fromEmail,
        replyToEmail,
        fromName,
        subject,
        embeddedData,
        sendDate,
      } = given as Partial<CreateReminderOptions>
      return await withWriteRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const body = JSON.stringify({
              message: { libraryId, messageId },
              header: { fromEmail, replyToEmail, fromName, subject },
              embeddedData,
              sendDate,
            })
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/distributions/${segment(distributionId)}/reminders`,
              body,
            })
            return inAction(
              'createReminder',
              safeParseCreateReminderResponse(response)
            )
          } catch (error) {
            return toFailure('createReminder', error)
          }
        }
      )
    } catch (error) {
      return toFailure('createReminder', error)
    }
  }
