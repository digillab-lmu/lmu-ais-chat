import z from 'zod';

/** `created_by` of every voucher the bot gateway creates. */
export const BOT_GATEWAY_VOUCHER_CREATED_BY = 'bot-gateway';

export const BOT_GATEWAY_MAX_USERS_PER_REQUEST = 500;

/** A top-up raises the limit of the calendar month in which it is applied. */
export const BOT_GATEWAY_TOP_UP_DURATION_MONTHS = 1;

export const botGatewayUsageRequestSchema = z.object({
  userIds: z.array(z.uuid()).min(1).max(BOT_GATEWAY_MAX_USERS_PER_REQUEST),
});

export const botGatewayTopUpRequestSchema = z.object({
  /** Chosen by the bot gateway per top-up; repeating it never adds a second voucher. */
  requestId: z.uuid(),
  userId: z.uuid(),
  createReason: z.string().min(1).max(500),
});

export type BotGatewayUsageRequest = z.infer<typeof botGatewayUsageRequestSchema>;
export type BotGatewayTopUpRequest = z.infer<typeof botGatewayTopUpRequestSchema>;

export type BotGatewayUserUsage =
  | {
      userId: string;
      status: 'ok';
      usedInCent: number;
      limitInCent: number;
      bonusInCent: number;
    }
  /** The user has never signed in to the chat, so there is no usage yet. */
  | {
      userId: string;
      status: 'unknown_user';
      usedInCent: 0;
      limitInCent: null;
      bonusInCent: 0;
    }
  /** The user belongs to another federal state; no data is returned. */
  | { userId: string; status: 'forbidden' };

export type BotGatewayUsageResult = {
  periodStart: string;
  periodEnd: string;
  users: BotGatewayUserUsage[];
};

export type BotGatewayTopUpVoucher = {
  code: string;
  increaseAmount: number;
  durationMonths: number;
  redeemedAt: string | null;
};

export type BotGatewayTopUpResult =
  | { status: 'applied' | 'already_applied'; voucher: BotGatewayTopUpVoucher }
  | { status: 'unknown_user' | 'forbidden' | 'code_conflict' };
