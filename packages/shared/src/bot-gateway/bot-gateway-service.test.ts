import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/db/functions/federal-state', () => ({
  dbGetFederalStateById: vi.fn(),
}));
vi.mock('@shared/db/functions/token-points', () => ({
  dbGetUsageInCentByUserIds: vi.fn(),
}));
vi.mock('@shared/db/functions/user', () => ({
  dbGetUserById: vi.fn(),
  dbGetUsersByIds: vi.fn(),
}));
vi.mock('@shared/db/functions/voucher', () => ({
  dbGetCreditIncreaseForCurrentMonthByUserIds: vi.fn(),
  dbGetVoucherByCode: vi.fn(),
  dbInsertRedeemedVoucher: vi.fn(),
}));

import { dbGetFederalStateById } from '@shared/db/functions/federal-state';
import { dbGetUsageInCentByUserIds } from '@shared/db/functions/token-points';
import { dbGetUserById, dbGetUsersByIds } from '@shared/db/functions/user';
import {
  dbGetCreditIncreaseForCurrentMonthByUserIds,
  dbGetVoucherByCode,
  dbInsertRedeemedVoucher,
} from '@shared/db/functions/voucher';
import { getBotGatewayUsage, topUpBotGatewayUser } from './bot-gateway-service';
import { deriveBotGatewayVoucherCode } from './voucher-code';

const STATE = 'TEST-STATE';
const STUDENT = '11111111-1111-4111-8111-111111111111';
const TEACHER = '22222222-2222-4222-8222-222222222222';
const OTHER_STATE_USER = '33333333-3333-4333-8333-333333333333';
const UNKNOWN = '44444444-4444-4444-8444-444444444444';
const REQUEST_ID = '55555555-5555-4555-8555-555555555555';

type FederalState = Awaited<ReturnType<typeof dbGetFederalStateById>>;
type Voucher = Awaited<ReturnType<typeof dbGetVoucherByCode>>;

const federalState = { id: STATE, studentPriceLimit: 100, teacherPriceLimit: 400 } as FederalState;

function mockUsers() {
  const users = [
    { id: STUDENT, federalStateId: STATE, userRole: 'student' as const },
    { id: TEACHER, federalStateId: STATE, userRole: 'teacher' as const },
    { id: OTHER_STATE_USER, federalStateId: 'OTHER-STATE', userRole: 'student' as const },
  ];
  vi.mocked(dbGetUsersByIds).mockImplementation(async (userIds) =>
    users.filter((user) => userIds.includes(user.id)),
  );
  vi.mocked(dbGetUsageInCentByUserIds).mockResolvedValue({
    learningScenarios: new Map([
      [STUDENT, 7],
      [TEACHER, 3],
    ]),
    characterSharedChats: new Map([[TEACHER, 2]]),
    chats: new Map([
      [STUDENT, 10.5],
      [TEACHER, 1],
    ]),
  });
  vi.mocked(dbGetCreditIncreaseForCurrentMonthByUserIds).mockResolvedValue(
    new Map([[STUDENT, 50]]),
  );
  vi.mocked(dbGetFederalStateById).mockResolvedValue(federalState);
}

function mockUser(federalStateId: string | null) {
  vi.mocked(dbGetUserById).mockResolvedValue({
    id: STUDENT,
    federalStateId,
    userRole: 'student',
  } as Awaited<ReturnType<typeof dbGetUserById>>);
}

const topUpRequest = {
  requestId: REQUEST_ID,
  userId: STUDENT,
  increaseAmount: 50,
  createReason: 'group 1001, person 7',
  federalStateId: STATE,
};

describe('getBotGatewayUsage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsers();
  });

  it('computes usage and limit like the chat, per role', async () => {
    const result = await getBotGatewayUsage({
      userIds: [STUDENT, TEACHER],
      federalStateId: STATE,
    });

    expect(result.users).toEqual([
      // learning scenario usage counts for students as well: 7 + 10.5
      { userId: STUDENT, status: 'ok', usedInCent: 17.5, limitInCent: 150, bonusInCent: 50 },
      { userId: TEACHER, status: 'ok', usedInCent: 6, limitInCent: 400, bonusInCent: 0 },
    ]);
    expect(new Date(result.periodStart).getTime()).toBeLessThan(
      new Date(result.periodEnd).getTime(),
    );
  });

  it('marks users without a chat account and returns nothing for other federal states', async () => {
    const result = await getBotGatewayUsage({
      userIds: [UNKNOWN, OTHER_STATE_USER],
      federalStateId: STATE,
    });

    expect(result.users).toEqual([
      { userId: UNKNOWN, status: 'unknown_user', usedInCent: 0, limitInCent: null, bonusInCent: 0 },
      { userId: OTHER_STATE_USER, status: 'forbidden' },
    ]);
  });

  it('queries usage and bonus only for users of the configured federal state', async () => {
    await getBotGatewayUsage({
      userIds: [STUDENT, OTHER_STATE_USER, UNKNOWN],
      federalStateId: STATE,
    });

    expect(dbGetUsageInCentByUserIds).toHaveBeenCalledWith(
      expect.objectContaining({ userIds: [STUDENT] }),
    );
    expect(dbGetCreditIncreaseForCurrentMonthByUserIds).toHaveBeenCalledWith([STUDENT]);
  });

  it('removes duplicates and normalizes the case of user ids', async () => {
    await getBotGatewayUsage({
      userIds: [STUDENT, STUDENT.toUpperCase()],
      federalStateId: STATE,
    });

    expect(dbGetUsersByIds).toHaveBeenCalledWith([STUDENT]);
  });

  it('fails if the configured federal state does not exist', async () => {
    vi.mocked(dbGetFederalStateById).mockResolvedValue(undefined);

    await expect(
      getBotGatewayUsage({ userIds: [STUDENT], federalStateId: STATE }),
    ).rejects.toThrow();
  });
});

describe('topUpBotGatewayUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects users without a chat account', async () => {
    vi.mocked(dbGetUserById).mockResolvedValue(undefined);

    expect(await topUpBotGatewayUser(topUpRequest)).toEqual({ status: 'unknown_user' });
    expect(dbInsertRedeemedVoucher).not.toHaveBeenCalled();
  });

  it('rejects users of another federal state', async () => {
    mockUser('OTHER-STATE');

    expect(await topUpBotGatewayUser(topUpRequest)).toEqual({ status: 'forbidden' });
    expect(dbInsertRedeemedVoucher).not.toHaveBeenCalled();
  });

  it('adds a redeemed voucher with the code derived from the request id', async () => {
    mockUser(STATE);
    vi.mocked(dbInsertRedeemedVoucher).mockResolvedValue({
      id: 'voucher-1',
      code: deriveBotGatewayVoucherCode(REQUEST_ID),
      increaseAmount: 50,
      durationMonths: 1,
      redeemedAt: new Date('2026-12-11T10:00:00Z'),
    } as Awaited<ReturnType<typeof dbInsertRedeemedVoucher>>);

    const result = await topUpBotGatewayUser(topUpRequest);

    expect(dbInsertRedeemedVoucher).toHaveBeenCalledWith({
      code: deriveBotGatewayVoucherCode(REQUEST_ID),
      increaseAmount: 50,
      durationMonths: 1,
      federalStateId: STATE,
      redeemedBy: STUDENT,
      createdBy: 'bot-gateway',
      createReason: 'group 1001, person 7',
    });
    expect(result).toEqual({
      status: 'applied',
      voucher: {
        code: deriveBotGatewayVoucherCode(REQUEST_ID),
        increaseAmount: 50,
        durationMonths: 1,
        redeemedAt: '2026-12-11T10:00:00.000Z',
      },
    });
  });

  it('returns the voucher of the first call when a request is repeated', async () => {
    mockUser(STATE);
    vi.mocked(dbInsertRedeemedVoucher).mockResolvedValue(undefined);
    vi.mocked(dbGetVoucherByCode).mockResolvedValue({
      code: deriveBotGatewayVoucherCode(REQUEST_ID),
      status: 'redeemed',
      redeemedBy: STUDENT,
      increaseAmount: 50,
      durationMonths: 1,
      createdBy: 'bot-gateway',
      redeemedAt: new Date('2026-12-11T10:00:00Z'),
    } as Voucher);

    const result = await topUpBotGatewayUser(topUpRequest);

    expect(result.status).toBe('already_applied');
  });

  it('returns the stored voucher when the configured amount changed before a repeat', async () => {
    mockUser(STATE);
    vi.mocked(dbInsertRedeemedVoucher).mockResolvedValue(undefined);
    vi.mocked(dbGetVoucherByCode).mockResolvedValue({
      code: deriveBotGatewayVoucherCode(REQUEST_ID),
      status: 'redeemed',
      redeemedBy: STUDENT,
      increaseAmount: 50,
      durationMonths: 1,
      createdBy: 'bot-gateway',
      redeemedAt: new Date('2026-12-11T10:00:00Z'),
    } as Voucher);

    const result = await topUpBotGatewayUser({ ...topUpRequest, increaseAmount: 80 });

    expect(result).toMatchObject({ status: 'already_applied', voucher: { increaseAmount: 50 } });
  });

  it('reports a conflict if the code belongs to a different voucher', async () => {
    mockUser(STATE);
    vi.mocked(dbInsertRedeemedVoucher).mockResolvedValue(undefined);
    vi.mocked(dbGetVoucherByCode).mockResolvedValue({
      code: deriveBotGatewayVoucherCode(REQUEST_ID),
      status: 'redeemed',
      redeemedBy: TEACHER,
      increaseAmount: 50,
      durationMonths: 1,
      createdBy: 'bot-gateway',
      redeemedAt: new Date('2026-12-11T10:00:00Z'),
    } as Voucher);

    expect(await topUpBotGatewayUser(topUpRequest)).toEqual({ status: 'code_conflict' });
  });
});
