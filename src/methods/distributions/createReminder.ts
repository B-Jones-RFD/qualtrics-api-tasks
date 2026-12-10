import type { ActionFactory, CreateReminderOptions } from '../../types.js'
import { toFailure } from '../../errors.js'
import { segment } from '../../utils/index.js'
import { safeParseCreateReminderResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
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
  async ({
    distributionId,
    libraryId,
    messageId,
    fromEmail,
    replyToEmail,
    fromName,
    subject,
    embeddedData,
    sendDate,
    ...request
  }) =>
    withWriteRetry(connectionOptions.retry, request.signal, async () => {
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
        return safeParseCreateReminderResponse(response)
      } catch (error) {
        return toFailure('createReminder', error)
      }
    })
