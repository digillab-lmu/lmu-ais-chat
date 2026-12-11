import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockTopUp } = vi.hoisted(() => ({ mockTopUp: vi.fn() }));
const mockEnv = vi.hoisted(() => ({
  botGatewayApiKey: 'test-bot-gateway-key' as string | undefined,
  botGatewayFederalStateId: 'TEST-STATE' as string | undefined,
  botGatewayTopUpAmountInCent: '40' as string | undefined,
}));

vi.mock('@/env', () => ({ env: mockEnv }));
vi.mock('@shared/bot-gateway/bot-gateway-service', () => ({ topUpBotGatewayUser: mockTopUp }));

import { POST } from './route';

const validBody = {
  requestId: '55555555-5555-4555-8555-555555555555',
  userId: '11111111-1111-4111-8111-111111111111',
  createReason: 'group 1001, person 7',
};

const buildRequest = (body: unknown, authorization = 'Bearer test-bot-gateway-key') =>
  new NextRequest('https://chat.example.com/api/v1/bot-gateway/top-up', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Authorization: authorization },
  });

describe('POST /api/v1/bot-gateway/top-up', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.botGatewayApiKey = 'test-bot-gateway-key';
    mockEnv.botGatewayFederalStateId = 'TEST-STATE';
    mockEnv.botGatewayTopUpAmountInCent = '40';
  });

  it('answers 404 with an invalid top-up amount', async () => {
    mockEnv.botGatewayTopUpAmountInCent = '0.5';
    const response = await POST(buildRequest(validBody));
    expect(response.status).toBe(404);
    expect(mockTopUp).not.toHaveBeenCalled();
  });

  it.each(['botGatewayApiKey', 'botGatewayFederalStateId', 'botGatewayTopUpAmountInCent'] as const)(
    'answers 404 without %s',
    async (variable) => {
      mockEnv[variable] = undefined;
      const response = await POST(buildRequest(validBody));
      expect(response.status).toBe(404);
      expect(mockTopUp).not.toHaveBeenCalled();
    },
  );

  it('answers 401 for a wrong key', async () => {
    const response = await POST(buildRequest(validBody, 'Bearer wrong'));
    expect(response.status).toBe(401);
    expect(mockTopUp).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid JSON', '{'],
    ['missing request id', { ...validBody, requestId: undefined }],
    ['a user id that is not a UUID', { ...validBody, userId: 'not-a-uuid' }],
    ['empty reason', { ...validBody, createReason: '' }],
  ])('answers 400 for %s', async (_, body) => {
    const response = await POST(buildRequest(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_request' });
    expect(mockTopUp).not.toHaveBeenCalled();
  });

  it('passes the configured amount and federal state to the service', async () => {
    mockTopUp.mockResolvedValue({ status: 'applied', voucher: { code: 'X' } });
    const response = await POST(buildRequest(validBody));
    expect(response.status).toBe(201);
    expect(mockTopUp).toHaveBeenCalledWith({
      ...validBody,
      increaseAmount: 40,
      federalStateId: 'TEST-STATE',
    });
  });

  it('ignores an amount sent by the caller', async () => {
    mockTopUp.mockResolvedValue({ status: 'applied', voucher: { code: 'X' } });
    await POST(buildRequest({ ...validBody, increaseAmount: 20_000 }));
    expect(mockTopUp).toHaveBeenCalledWith(expect.objectContaining({ increaseAmount: 40 }));
  });

  it('answers 200 for a repeated request', async () => {
    mockTopUp.mockResolvedValue({ status: 'already_applied', voucher: { code: 'X' } });
    const response = await POST(buildRequest(validBody));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'already_applied', voucher: { code: 'X' } });
  });

  it.each([
    ['unknown_user', 404],
    ['forbidden', 403],
    ['code_conflict', 409],
  ])('maps %s to %i', async (status, httpStatus) => {
    mockTopUp.mockResolvedValue({ status });
    const response = await POST(buildRequest(validBody));
    expect(response.status).toBe(httpStatus);
    expect(await response.json()).toEqual({ error: status });
  });

  it('answers 500 on unexpected errors', async () => {
    mockTopUp.mockRejectedValue(new Error('database down'));
    const response = await POST(buildRequest(validBody));
    expect(response.status).toBe(500);
  });
});
