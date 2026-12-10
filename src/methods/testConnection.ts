import type {
  ConnectionContext,
  ConnectionOptions,
  RequestOptions,
  Result,
  WhoAmI,
} from '../types.js'
import { toFailure } from '../errors.js'
import { inAction } from '../utils/index.js'
import { safeParseWhoAmI } from '../utils/parsers.js'
import { execute } from '../qualtrics/index.js'
import { createConnectionContext } from '../context.js'
import { withRetry } from '../retry.js'
import { checkCallOptions } from './callOptions.js'

/**
 * Calls `/API/v3/whoami` with the connection's credentials (or the
 * {@link RequestOptions} given) and resolves to the caller's identity.
 *
 * Standalone form of {@link Connection.testConnection}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/dc58b844b8a14-who-am-i
 */
export const testConnection =
  (
    connectionOptions: ConnectionOptions,
    context: ConnectionContext = createConnectionContext(connectionOptions)
  ) =>
  async (options?: RequestOptions): Promise<Result<WhoAmI>> => {
    try {
      const { request } = checkCallOptions(options)
      return await withRetry(
        connectionOptions.retry,
        request.signal,
        async () => {
          try {
            const response = await execute({
              connectionOptions,
              context,
              request,
              route: '/API/v3/whoami',
            })
            return inAction('testConnection', safeParseWhoAmI(response))
          } catch (error) {
            return toFailure('testConnection', error)
          }
        }
      )
    } catch (error) {
      return toFailure('testConnection', error)
    }
  }
