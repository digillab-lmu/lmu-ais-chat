import { dbGetFederalStateById } from '@shared/db/functions/federal-state';
import { dbGetUsageInCentByUserIds } from '@shared/db/functions/token-points';
import { dbGetUserById, dbGetUsersByIds } from '@shared/db/functions/user';
import {
  dbGetCreditIncreaseForCurrentMonthByUserIds,
  dbGetVoucherByCode,
  dbInsertRedeemedVoucher,
} from '@shared/db/functions/voucher';
import { UserRole, VoucherSelectModel } from '@shared/db/schema';
import { getEndOfCurrentMonth, getStartOfCurrentMonth } from '@shared/utils/date';
import {
  BOT_GATEWAY_TOP_UP_DURATION_MONTHS,
  BOT_GATEWAY_VOUCHER_CREATED_BY,
  type BotGatewayTopUpRequest,
  type BotGatewayTopUpResult,
  type BotGatewayTopUpVoucher,
  type BotGatewayUsageResult,
  type BotGatewayUserUsage,
} from './bot-gateway';
import { deriveBotGatewayVoucherCode } from './voucher-code';

/**
 * Current month usage and limit per user, computed like the chat does it
 * (`getUsedBudgetInCentByUser`, `getMaxBudgetInCentByUser`), but with grouped queries.
 * Only users of `federalStateId` get data.
 */
export async function getBotGatewayUsage({
  userIds,
  federalStateId,
}: {
  userIds: string[];
  federalStateId: string;
}): Promise<BotGatewayUsageResult> {
  const uniqueUserIds = [...new Set(userIds.map((userId) => userId.toLowerCase()))];
  const startDate = getStartOfCurrentMonth();
  const endDate = getEndOfCurrentMonth();

  const users = await dbGetUsersByIds(uniqueUserIds);
  const usersById = new Map(users.map((user) => [user.id, user]));
  const allowedUserIds = users
    .filter((user) => user.federalStateId === federalStateId)
    .map((user) => user.id);

  const [usage, bonusByUserId, federalState] = await Promise.all([
    dbGetUsageInCentByUserIds({ userIds: allowedUserIds, startDate, endDate }),
    dbGetCreditIncreaseForCurrentMonthByUserIds(allowedUserIds),
    allowedUserIds.length > 0 ? dbGetFederalStateById(federalStateId) : undefined,
  ]);

  if (allowedUserIds.length > 0 && federalState === undefined) {
    throw new Error(`Federal state ${federalStateId} of the bot gateway not found`);
  }

  const result = uniqueUserIds.map((userId): BotGatewayUserUsage => {
    const user = usersById.get(userId);
    if (user === undefined) {
      return { userId, status: 'unknown_user', usedInCent: 0, limitInCent: null, bonusInCent: 0 };
    }
    if (user.federalStateId !== federalStateId || federalState === undefined) {
      return { userId, status: 'forbidden' };
    }

    // Same order of addition as getUsedBudgetInCentByUser; students have no shared chats.
    const learningScenarioUsageInCent =
      user.userRole !== 'student' ? (usage.learningScenarios.get(userId) ?? 0) : 0;
    const usedInCent =
      learningScenarioUsageInCent +
      (usage.characterSharedChats.get(userId) ?? 0) +
      (usage.chats.get(userId) ?? 0);

    const bonusInCent = bonusByUserId.get(userId) ?? 0;

    return {
      userId,
      status: 'ok',
      usedInCent,
      limitInCent: getLimitInCent({ userRole: user.userRole, federalState, bonusInCent }),
      bonusInCent,
    };
  });

  return {
    periodStart: startDate.toISOString(),
    periodEnd: endDate.toISOString(),
    users: result,
  };
}

/** Same rule as getMaxBudgetInCentByUser. */
function getLimitInCent({
  userRole,
  federalState,
  bonusInCent,
}: {
  userRole: UserRole;
  federalState: { studentPriceLimit: number; teacherPriceLimit: number };
  bonusInCent: number;
}) {
  if (userRole === 'student') return federalState.studentPriceLimit + bonusInCent;
  if (userRole === 'teacher') return federalState.teacherPriceLimit + bonusInCent;
  return 500;
}

/**
 * Raises the current month limit of a user by `increaseAmount` (the configured top-up amount)
 * by adding a voucher that is already redeemed. The voucher code is derived from `requestId`:
 * repeating a request returns the voucher of the first call instead of adding a second one,
 * even if the configured amount has changed in between.
 */
export async function topUpBotGatewayUser({
  requestId,
  userId,
  increaseAmount,
  createReason,
  federalStateId,
}: BotGatewayTopUpRequest & {
  increaseAmount: number;
  federalStateId: string;
}): Promise<BotGatewayTopUpResult> {
  const user = await dbGetUserById({ userId: userId.toLowerCase() });
  if (user === undefined) return { status: 'unknown_user' };
  if (user.federalStateId !== federalStateId) return { status: 'forbidden' };

  const code = deriveBotGatewayVoucherCode(requestId);

  const inserted = await dbInsertRedeemedVoucher({
    code,
    increaseAmount,
    durationMonths: BOT_GATEWAY_TOP_UP_DURATION_MONTHS,
    federalStateId,
    redeemedBy: user.id,
    createdBy: BOT_GATEWAY_VOUCHER_CREATED_BY,
    createReason,
  });

  if (inserted !== undefined) {
    return { status: 'applied', voucher: toTopUpVoucher(inserted) };
  }

  const existing = await dbGetVoucherByCode(code);
  if (
    existing !== undefined &&
    existing.status === 'redeemed' &&
    existing.redeemedBy === user.id &&
    existing.createdBy === BOT_GATEWAY_VOUCHER_CREATED_BY
  ) {
    return { status: 'already_applied', voucher: toTopUpVoucher(existing) };
  }

  return { status: 'code_conflict' };
}

function toTopUpVoucher(
  voucher: Pick<VoucherSelectModel, 'code' | 'increaseAmount' | 'durationMonths' | 'redeemedAt'>,
): BotGatewayTopUpVoucher {
  return {
    code: voucher.code,
    increaseAmount: voucher.increaseAmount,
    durationMonths: voucher.durationMonths,
    redeemedAt: voucher.redeemedAt ? new Date(voucher.redeemedAt).toISOString() : null,
  };
}
