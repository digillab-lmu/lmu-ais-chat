import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logDebug: vi.fn(),
  logError: vi.fn(),
  logWarning: vi.fn(),
}));

vi.mock('@shared/logging', () => mocks);

import { createAuthLogger } from './logger';

describe('createAuthLogger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('has no debug handler by default, so Auth.js keeps its debug output off', () => {
    const logger = createAuthLogger(false);

    expect(logger).not.toHaveProperty('debug');
  });

  it('forwards debug messages only when AUTH_DEBUG is enabled', () => {
    const logger = createAuthLogger(true);

    logger.debug?.('authorization result', { access_token: 'token' });

    expect(mocks.logDebug).toHaveBeenCalledWith('authorization result', {
      metadata: { access_token: 'token' },
    });
  });

  it('always forwards errors and warnings', () => {
    const logger = createAuthLogger(false);
    const error = new Error('boom');

    logger.error?.(error);
    logger.warn?.('debug-enabled');

    expect(mocks.logError).toHaveBeenCalledWith('Error in nextauth', error);
    expect(mocks.logWarning).toHaveBeenCalledWith(
      'Warning from nextauth: debug-enabled. Read more: https://warnings.authjs.dev',
    );
  });
});
