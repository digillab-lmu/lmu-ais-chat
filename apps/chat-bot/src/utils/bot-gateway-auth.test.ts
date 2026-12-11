import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  botGatewayApiKey: undefined as string | undefined,
  botGatewayFederalStateId: undefined as string | undefined,
  botGatewayTopUpAmountInCent: undefined as number | undefined,
}));

vi.mock('@/env', () => ({ env: mockEnv }));

import { checkBotGatewayAccess, isBotGatewayApiKeyValid } from './bot-gateway-auth';

const KEY = 'a-long-random-test-key-for-the-bot-gateway';

const headersWith = (authorization?: string) =>
  new Headers(authorization === undefined ? {} : { Authorization: authorization });

describe('isBotGatewayApiKeyValid', () => {
  it('accepts the exact bearer token', () => {
    expect(isBotGatewayApiKeyValid(`Bearer ${KEY}`, KEY)).toBe(true);
  });

  it.each([
    ['missing header', null],
    ['wrong key', 'Bearer wrong'],
    ['key with suffix', `Bearer ${KEY}x`],
    ['key without scheme', KEY],
    ['other scheme', `Basic ${KEY}`],
    ['lowercase scheme', `bearer ${KEY}`],
    ['empty token', 'Bearer '],
  ])('rejects %s', (_, authorization) => {
    expect(isBotGatewayApiKeyValid(authorization, KEY)).toBe(false);
  });
});

describe('checkBotGatewayAccess', () => {
  beforeEach(() => {
    mockEnv.botGatewayApiKey = KEY;
    mockEnv.botGatewayFederalStateId = 'TEST-STATE';
    mockEnv.botGatewayTopUpAmountInCent = 40;
  });

  it('is disabled without a key', () => {
    mockEnv.botGatewayApiKey = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
  });

  it('is disabled without a federal state', () => {
    mockEnv.botGatewayFederalStateId = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
  });

  it('is disabled without a top-up amount', () => {
    mockEnv.botGatewayTopUpAmountInCent = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
  });

  it('rejects a wrong key', () => {
    expect(checkBotGatewayAccess(headersWith('Bearer wrong'))).toEqual({
      status: 'unauthorized',
    });
  });

  it('returns the configured federal state for the right key', () => {
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({
      status: 'authorized',
      federalStateId: 'TEST-STATE',
      topUpAmountInCent: 40,
    });
  });
});
