import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  botGatewayApiKey: undefined as string | undefined,
  botGatewayFederalStateId: undefined as string | undefined,
  botGatewayTopUpAmountInCent: undefined as string | undefined,
}));
const { mockLogError } = vi.hoisted(() => ({ mockLogError: vi.fn() }));

vi.mock('@/env', () => ({ env: mockEnv }));
vi.mock('@shared/logging', () => ({ logError: mockLogError }));

import {
  checkBotGatewayAccess,
  isBotGatewayApiKeyValid,
  parseBotGatewayTopUpAmount,
} from './bot-gateway-auth';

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

describe('parseBotGatewayTopUpAmount', () => {
  it.each([
    ['1', 1],
    ['40', 40],
    ['050', 50],
    ['20000', 20_000],
  ])('accepts %s', (value, expected) => {
    expect(parseBotGatewayTopUpAmount(value)).toBe(expected);
  });

  it.each([undefined, '', '0', '20001', '0.5', '-5', 'abc', '1e2', '0x32', ' 50', '50 ', '5,0'])(
    'rejects %j',
    (value) => {
      expect(parseBotGatewayTopUpAmount(value)).toBeUndefined();
    },
  );
});

describe('checkBotGatewayAccess', () => {
  beforeEach(() => {
    mockEnv.botGatewayApiKey = KEY;
    mockEnv.botGatewayFederalStateId = 'TEST-STATE';
    mockEnv.botGatewayTopUpAmountInCent = '40';
    mockLogError.mockClear();
  });

  it('is disabled without a key', () => {
    mockEnv.botGatewayApiKey = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
  });

  it('is disabled without a federal state', () => {
    mockEnv.botGatewayFederalStateId = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
  });

  it('is disabled without a top-up amount, without logging an error', () => {
    mockEnv.botGatewayTopUpAmountInCent = undefined;
    expect(checkBotGatewayAccess(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it('is disabled with an invalid top-up amount and logs that once per process', async () => {
    vi.resetModules();
    const { checkBotGatewayAccess: freshCheck } = await import('./bot-gateway-auth');
    mockEnv.botGatewayTopUpAmountInCent = 'abc';

    expect(freshCheck(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });
    expect(freshCheck(headersWith(`Bearer ${KEY}`))).toEqual({ status: 'disabled' });

    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0]?.[0]).toContain('BOT_GATEWAY_TOP_UP_AMOUNT_IN_CENT');
    expect(mockLogError.mock.calls[0]?.[0]).not.toContain('abc');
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
