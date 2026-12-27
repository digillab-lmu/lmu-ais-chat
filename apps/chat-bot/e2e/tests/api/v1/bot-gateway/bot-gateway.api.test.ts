import test, { expect } from '@playwright/test';
import { db } from '@shared/db';
import {
  conversationUsageTracking,
  llmModelTable,
  sharedCharacterChatUsageTrackingTable,
  sharedLearningScenarioUsageTracking,
  userTable,
  VoucherTable,
} from '@shared/db/schema';
import { getFederalStateById } from '@shared/federal-states/federal-state-service';
import { getBotGatewayUsage, topUpBotGatewayUser } from '@shared/bot-gateway/bot-gateway-service';
import {
  getMaxBudgetInCentByUser,
  getUsedBudgetInCentByUser,
} from '@shared/users/user-budget-service';
import { getStartOfCurrentMonth } from '@shared/utils/date';
import { generateUUID } from '@shared/utils/uuid';
import { eq, inArray } from 'drizzle-orm';
import {
  mockConversationUsage,
  mockLlmModel,
  mockSharedCharacterChatUsage,
  mockSharedSchoolConversationUsage,
} from '../../../../utils/mock';
import { E2E_FEDERAL_STATE } from '../../../../utils/const';
import { generateRandomString } from '../../../../utils/random';

// Reconciliation: the bot gateway API must report exactly what the chat itself computes.
test.describe('bot gateway usage and top-up', () => {
  test.describe.configure({ mode: 'serial' });

  let studentId = '';
  let teacherId = '';
  const modelId = generateUUID();

  // Ten days before the current month starts, so that time zone differences cannot move it.
  const lastMonth = () => new Date(getStartOfCurrentMonth().getTime() - 10 * 24 * 60 * 60 * 1000);

  test.beforeAll(async () => {
    await db.insert(llmModelTable).values({ ...mockLlmModel(), id: modelId });

    const users = await db
      .insert(userTable)
      .values([
        { schoolIds: [], federalStateId: E2E_FEDERAL_STATE, userRole: 'student' },
        { schoolIds: [], federalStateId: E2E_FEDERAL_STATE, userRole: 'teacher' },
      ])
      .returning({ id: userTable.id });
    studentId = users[0]!.id;
    teacherId = users[1]!.id;

    for (const userId of [studentId, teacherId]) {
      // Values that are exact in binary floating point, so the order of addition does not matter.
      for (const costsInCent of [1.25, 1.25]) {
        await db
          .insert(conversationUsageTracking)
          .values({ ...mockConversationUsage(), userId, modelId, costsInCent });
      }
      await db
        .insert(sharedCharacterChatUsageTrackingTable)
        .values({ ...mockSharedCharacterChatUsage(), userId, modelId, costsInCent: 2.5 });
      await db
        .insert(sharedLearningScenarioUsageTracking)
        .values({ ...mockSharedSchoolConversationUsage(), userId, modelId, costsInCent: 4 });
      // Usage of the previous month does not count.
      await db.insert(conversationUsageTracking).values({
        ...mockConversationUsage(),
        userId,
        modelId,
        costsInCent: 1000,
        createdAt: lastMonth(),
      });
    }

    // A top-up of the previous month does not count.
    await db.insert(VoucherTable).values({
      code: generateRandomString(16).toUpperCase(),
      increaseAmount: 7000,
      durationMonths: 1,
      status: 'redeemed',
      validUntil: lastMonth(),
      federalStateId: E2E_FEDERAL_STATE,
      redeemedBy: studentId,
      redeemedAt: lastMonth(),
      createdBy: 'bot-gateway',
    });
  });

  test.afterAll(async () => {
    const userIds = [studentId, teacherId].filter(Boolean);
    if (userIds.length === 0) return;
    await db.transaction(async (tx) => {
      await tx.delete(VoucherTable).where(inArray(VoucherTable.redeemedBy, userIds));
      await tx
        .delete(conversationUsageTracking)
        .where(inArray(conversationUsageTracking.userId, userIds));
      await tx
        .delete(sharedCharacterChatUsageTrackingTable)
        .where(inArray(sharedCharacterChatUsageTrackingTable.userId, userIds));
      await tx
        .delete(sharedLearningScenarioUsageTracking)
        .where(inArray(sharedLearningScenarioUsageTracking.userId, userIds));
      await tx.delete(userTable).where(inArray(userTable.id, userIds));
      await tx.delete(llmModelTable).where(eq(llmModelTable.id, modelId));
    });
  });

  test('top-up adds one redeemed voucher, a repeated request adds nothing', async () => {
    const request = {
      requestId: generateUUID(),
      userId: studentId,
      increaseAmount: 50,
      createReason: 'e2e reconciliation',
      federalStateId: E2E_FEDERAL_STATE,
    };

    const first = await topUpBotGatewayUser(request);
    const second = await topUpBotGatewayUser(request);

    expect(first.status).toBe('applied');
    expect(second.status).toBe('already_applied');
    if (first.status !== 'applied' || second.status !== 'already_applied') return;
    expect(second.voucher.code).toBe(first.voucher.code);

    const vouchers = await db
      .select()
      .from(VoucherTable)
      .where(eq(VoucherTable.code, first.voucher.code));
    expect(vouchers).toHaveLength(1);
    expect(vouchers[0]).toMatchObject({
      status: 'redeemed',
      redeemedBy: studentId,
      increaseAmount: 50,
      durationMonths: 1,
      createdBy: 'bot-gateway',
    });
  });

  test('usage and limit match the chat for students and teachers', async () => {
    const unknownUserId = generateUUID();
    const result = await getBotGatewayUsage({
      userIds: [studentId, teacherId, unknownUserId],
      federalStateId: E2E_FEDERAL_STATE,
    });
    const federalState = await getFederalStateById(E2E_FEDERAL_STATE);

    for (const [userId, userRole] of [
      [studentId, 'student'],
      [teacherId, 'teacher'],
    ] as const) {
      const user = { id: userId, userRole };
      const entry = result.users.find((u) => u.userId === userId);
      expect(entry).toEqual({
        userId,
        status: 'ok',
        usedInCent: await getUsedBudgetInCentByUser({ user }),
        limitInCent: await getMaxBudgetInCentByUser({ user, federalState }),
        bonusInCent: userRole === 'student' ? 50 : 0,
      });
    }

    // both roles: 1.25 + 1.25 + 2.5 + 4 (learning scenarios count for students as well)
    expect(result.users.find((u) => u.userId === studentId)).toMatchObject({ usedInCent: 9 });
    expect(result.users.find((u) => u.userId === teacherId)).toMatchObject({ usedInCent: 9 });

    expect(result.users.find((u) => u.userId === unknownUserId)).toEqual({
      userId: unknownUserId,
      status: 'unknown_user',
      usedInCent: 0,
      limitInCent: null,
      bonusInCent: 0,
    });
  });

  test('users of another federal state get no data and no top-up', async () => {
    const result = await getBotGatewayUsage({
      userIds: [studentId],
      federalStateId: 'OTHER-FEDERAL-STATE',
    });
    expect(result.users).toEqual([{ userId: studentId, status: 'forbidden' }]);

    const topUp = await topUpBotGatewayUser({
      requestId: generateUUID(),
      userId: studentId,
      increaseAmount: 50,
      createReason: 'e2e reconciliation',
      federalStateId: 'OTHER-FEDERAL-STATE',
    });
    expect(topUp).toEqual({ status: 'forbidden' });
  });
});
