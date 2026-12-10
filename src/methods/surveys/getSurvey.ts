import type {
  ConnectionContext,
  ConnectionOptions,
  GetSurveyOptions,
  Result,
  Survey,
} from '../../types.js'
import { toFailure } from '../../errors.js'
import { inAction, segment } from '../../utils/index.js'
import { safeParseSurvey } from '../../utils/parsers.js'
import { execute } from '../../qualtrics/index.js'
import { createConnectionContext } from '../../context.js'
import { withRetry } from '../../retry.js'
import { checkCallOptions, text } from '../callOptions.js'

/**
 * Resolves to one survey by its id: its name, owner and status, and whatever
 * else Qualtrics returns, typed as `T` (default {@link Survey}).
 *
 * Standalone form of {@link Connection.getSurvey}, which documents the
 * options and result in full.
 * @param connectionOptions - Datacenter, credentials, timeout and retry for the action.
 * @param context - Shared per-connection state; a fresh one when omitted.
 * @returns The bound action.
 * @see https://api.qualtrics.com/73d7e07ec68b2-get-survey
 */
export const getSurvey =
  (
    connectionOptions: ConnectionOptions,
    context: ConnectionContext = createConnectionContext(connectionOptions)
  ) =>
  async <T = Survey>(options: GetSurveyOptions): Promise<Result<T>> => {
    try {
      const { request, given } = checkCallOptions(options)
      const surveyId = text(given, 'surveyId')
      return await withRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: `/API/v3/surveys/${segment(surveyId)}`,
            })
            // The parser checks the fields Survey requires; a caller's own T
            // is trusted for the rest, as the JSDoc of Survey says.
            return inAction(
              'getSurvey',
              safeParseSurvey(response)
            ) as Result<unknown> as Result<T>
          } catch (error) {
            return toFailure('getSurvey', error)
          }
        }
      )
    } catch (error) {
      return toFailure('getSurvey', error)
    }
  }
