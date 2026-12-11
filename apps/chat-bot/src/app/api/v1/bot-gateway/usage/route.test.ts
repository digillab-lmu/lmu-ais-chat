import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetUsage } = vi.hoisted(() => ({ mockGetUsage: vi.fn() }));
const mockEnv = vi.hoisted(() => ({
  botGatewayApiKey: 'test-bot-gateway-key' as string | undefined,
  botGatewayFederalStateId: 'TEST-STATE' as string | undefined,
  botGatewayTopUpAmountInCent: '40' as string | undefined,
}));

vi.mock('@/env', () => ({ env: mockEnv }));
vi.mock('@shared/bot-gateway/bot-gateway-service', () => ({ getBotGatewayUsage: mockGetUsage }));

import { POST } from './route';

const USER = '11111111-1111-4111-8111-111111111111';

const buildRequest = (body: unknown, authorization = 'Bearer test-bot-gateway-key') =>
  new NextRequest('https://chat.example.com/api/v1/bot-gateway/usage', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: authorization },
  });

describe('POST /api/v1/bot-gateway/usage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.botGatewayApiKey = 'test-bot-gateway-key';
    mockEnv.botGatewayFederalStateId = 'TEST-STATE';
    mockEnv.botGatewayTopUpAmountInCent = '40';
  });

  it('answers 404 when no federal state is configured', async () => {
    mockEnv.botGatewayFederalStateId = undefined;
    const response = await POST(buildRequest({ userIds: [USER] }));
    expect(response.status).toBe(404);
  });

  it('answers 404 with an invalid top-up amount', async () => {
    mockEnv.botGatewayTopUpAmountInCent = 'abc';
    const response = await POST(buildRequest({ userIds: [USER] }));
    expect(response.status).toBe(404);
    expect(mockGetUsage).not.toHaveBeenCalled();
  });

  it('answers 401 without a key', async () => {
    const response = await POST(buildRequest({ userIds: [USER] }, ''));
    expect(response.status).toBe(401);
    expect(mockGetUsage).not.toHaveBeenCalled();
  });

  it.each([
    ['no users', { userIds: [] }],
    ['a user id that is not a UUID', { userIds: ['not-a-uuid'] }],
    ['more than 500 users', { userIds: Array.from({ length: 501 }, () => USER) }],
  ])('answers 400 for %s', async (_, body) => {
    const response = await POST(buildRequest(body));
    expect(response.status).toBe(400);
    expect(mockGetUsage).not.toHaveBeenCalled();
  });

  it('returns the usage of the configured federal state', async () => {
    const usage = { periodStart: 's', periodEnd: 'e', users: [] };
    mockGetUsage.mockResolvedValue(usage);
    const response = await POST(buildRequest({ userIds: [USER] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(usage);
    expect(mockGetUsage).toHaveBeenCalledWith({ userIds: [USER], federalStateId: 'TEST-STATE' });
  });
});
