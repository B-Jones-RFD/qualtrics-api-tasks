import type {
  ActionFactory,
  Distribution,
  GetDistributionOptions,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { segment } from '../../utils/index.js'
import { safeParseGetDistribution } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { withRetry } from '../../retry.js'

/**
 * Resolves to one distribution by its id.
 *
 * Standalone form of {@link Connection.getDistribution}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/f5b1d8775d803-get-distribution
 */
export const getDistribution: ActionFactory<
  GetDistributionOptions,
  Distribution
> =
  (connectionOptions, context = createConnectionContext(connectionOptions)) =>
  async ({ distributionId, surveyId, ...request }) =>
    withRetry(connectionOptions.retry, request.signal, async () => {
      try {
        const qs = new URLSearchParams({ surveyId })
        const response = await execute({
          connectionOptions,
          context,
          request,
          route: `/API/v3/distributions/${segment(distributionId)}?${qs.toString()}`,
        })
        return safeParseGetDistribution(response)
      } catch (error) {
        return toFailure('getDistribution', error)
      }
    })
