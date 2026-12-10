import type {
  ActionFactory,
  BearerTokenResponse,
  GetBearerTokenOptions,
} from '../types.js'
import { toFailure } from '../errors.js'
import { inAction } from '../utils/index.js'
import { checkCallOptions, credential } from './callOptions.js'
import { withRetry } from '../retry.js'
import { safeParseOAuthToken } from '../utils/parsers.js'
import { execute } from '../qualtrics/index.js'

/**
 * Requests an OAuth client-credentials token and returns it with its
 * lifetime. Used by {@link getBearerToken} and by the managed token cache.
 * @internal
 */
export const requestBearerToken: ActionFactory<
  GetBearerTokenOptions,
  BearerTokenResponse
> = (connectionOptions) => async (options) => {
  try {
    const { request: checked, given } = checkCallOptions(options)
    // A token request authenticates with the client credentials alone.
    const request = { timeout: checked.timeout, signal: checked.signal }
    const clientId = credential(given, 'clientId')
    const clientSecret = credential(given, 'clientSecret')
    const scope = credential(given, 'scope')
    return await withRetry(
      connectionOptions.retry,
      request.signal,
      async () => {
        try {
          const headers = new Headers({
            Authorization:
              'Basic ' +
              Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          })
          const body = new URLSearchParams({
            grant_type: 'client_credentials',
            scope,
          })
          const response = await execute({
            connectionOptions,
            request,
            route: '/oauth2/token',
            headers,
            body,
          })
          return inAction('getBearerToken', safeParseOAuthToken(response))
        } catch (error) {
          return toFailure('getBearerToken', error)
        }
      }
    )
  } catch (error) {
    return toFailure('getBearerToken', error)
  }
}

/**
 * Requests an OAuth client-credentials access token and resolves to the token.
 *
 * To let the connection manage the token for you, pass the same credentials
 * as `ConnectionOptions.oauth` instead.
 * Standalone form of {@link Connection.getBearerToken}, which documents the
 * options and result in full.
 * @see https://api.qualtrics.com/9398592961ced-o-auth-authentication-client-credentials
 */
export const getBearerToken: ActionFactory<GetBearerTokenOptions, string> =
  (connectionOptions) => async (options) => {
    const res = await requestBearerToken(connectionOptions)(options)
    return res.success ? { success: true, data: res.data.accessToken } : res
  }
