import type {
  ActionFactory,
  Distribution,
  ListDistributionsOptions,
  PagedResponse,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction } from '../../utils/index.js'
import { safeParseListDistributions } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { checkCallOptions, text } from '../callOptions.js'
import { withRetry } from '../../retry.js'

/**
 * Lists a survey's distributions and resolves to the first page.
 *
 * Standalone form of {@link Connection.listDistributions}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/234bb6b16cf6d-list-distributions
 */
export const listDistributions: ActionFactory<
  ListDistributionsOptions,
  PagedResponse<Distribution>
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async (options) => {
    try {
      const { request, given } = checkCallOptions(options)
      const surveyId = text(given, 'surveyId')
      const {
        distributionRequestType,
        mailingListId,
        sendStartDate,
        sendEndDate,
        skipToken,
        useNewPaginationScheme,
        pageSize,
      } = given as Partial<ListDistributionsOptions>
      return await withRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const qs = new URLSearchParams({ surveyId })
            if (sendStartDate)
              qs.append('sendStartDate', sendStartDate.toISOString())
            if (sendEndDate) qs.append('sendEndDate', sendEndDate.toISOString())
            if (mailingListId) qs.append('mailingListId', mailingListId)
            if (distributionRequestType)
              qs.append('distributionRequestType', distributionRequestType)
            if (skipToken) qs.append('skipToken', skipToken)
            if (useNewPaginationScheme)
              qs.append(
                'useNewPaginationScheme',
                useNewPaginationScheme.toString()
              )
            if (pageSize) qs.append('pageSize', pageSize.toString())

            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/distributions?${qs.toString()}`,
            })
            return inAction(
              'listDistributions',
              safeParseListDistributions(response)
            )
          } catch (error) {
            return toFailure('listDistributions', error)
          }
        }
      )
    } catch (error) {
      return toFailure('listDistributions', error)
    }
  }
