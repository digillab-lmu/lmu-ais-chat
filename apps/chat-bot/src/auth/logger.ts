import type { NextAuthConfig } from 'next-auth';
import { logDebug, logError, logWarning } from '@shared/logging';

/**
 * Logger for Auth.js.
 *
 * Auth.js debug messages contain the tokens and profile data (name, e-mail, school) of the person
 * signing in. Auth.js silences them unless `debug` is set, but a custom `debug` handler overrides
 * that, so the handler is only added when debugging is enabled explicitly (`AUTH_DEBUG=true`).
 */
export function createAuthLogger(authDebug: boolean): NonNullable<NextAuthConfig['logger']> {
  return {
    error(error) {
      logError(`Error in nextauth`, error);
    },
    warn(code) {
      const url = `https://warnings.authjs.dev`;
      logWarning(`Warning from nextauth: ${code}. Read more: ${url}`);
    },
    ...(authDebug
      ? {
          debug(message, metadata) {
            logDebug(message, { metadata });
          },
        }
      : {}),
  };
}
