import type { ActionFactory, CreateDistributionOptions } from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction } from '../../utils/index.js'
import { safeParseCreateDistributionResponse } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { withWriteRetry } from '../../retry.js'

/**
 * Creates a survey distribution and resolves to its id.
 *
 * Recipients are `mailingListId` (optionally narrowed to `contactId`) or
 * `transactionBatchId`.
 * Standalone form of {@link Connection.createDistribution}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/573e3f0a94888-create-distribution
 */
export const createDistribution: ActionFactory<
  CreateDistributionOptions,
  string
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const libraryId = text(given, 'libraryId')
      const messageId = text(given, 'messageId')
      const surveyId = text(given, 'surveyId')
      const {
        messageText,
        mailingListId,
        contactId,
        transactionBatchId,
        directoryId,
        fromEmail,
        replyToEmail,
        fromName,
        subject,
        expirationDate,
        type,
        embeddedData,
        sendDate,
      } = given as Partial<CreateDistributionOptions>
      return await withWriteRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const body = JSON.stringify({
              message: { libraryId, messageId, messageText },
              recipients: {
                mailingListId,
                contactId,
                transactionBatchId,
                directoryId,
              },
              header: { fromEmail, replyToEmail, fromName, subject },
              surveyLink: { surveyId, expirationDate, type },
              embeddedData,
              sendDate,
            })
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: '/API/v3/distributions',
              body,
            })
            return inAction(
              'createDistribution',
              safeParseCreateDistributionResponse(response)
            )
          } catch (error) {
            return toFailure('createDistribution', error)
          }
        }
      )
    } catch (error) {
      return toFailure('createDistribution', error)
    }
  }
