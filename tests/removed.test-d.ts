/**
 * Type-checked by `tsc -p tests` (pnpm lint) and never run: each directive
 * fails the lint step if the removed name comes back.
 */
// @ts-expect-error createConnection was removed in 5.0; use createQualtricsConnection.
import { createConnection } from '../src/index.js'
import { createQualtricsConnection } from '../src/index.js'
import type { DistributionOptions } from '../src/index.js'

export function removed(options: DistributionOptions) {
  const connection = createQualtricsConnection({ datacenterId: 'ca1' })
  return [
    createConnection,
    connection.distributeSurveys({
      ...options,
      // @ts-expect-error reminderMessageText was removed in 5.0; it never had an effect.
      reminderMessageText: 'Please take the survey',
    }),
  ]
}
