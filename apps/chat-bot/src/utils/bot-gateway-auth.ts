import { env } from '@/env';
import { logError } from '@shared/logging';
import { createHash, timingSafeEqual } from 'node:crypto';

const BEARER_PREFIX = 'Bearer ';

/** Same bounds as vouchers created in the admin app. */
const TOP_UP_AMOUNT_MIN_IN_CENT = 1;
const TOP_UP_AMOUNT_MAX_IN_CENT = 20_000;

let invalidTopUpAmountLogged = false;

export type BotGatewayAccess =
  | { status: 'disabled' }
  | { status: 'unauthorized' }
  | { status: 'authorized'; federalStateId: string; topUpAmountInCent: number };

function sha256(value: string) {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Compares the bearer token in constant time. Both sides are hashed first,
 * so neither the content nor the length of the key leaks through timing.
 */
export function isBotGatewayApiKeyValid(authorization: string | null, apiKey: string) {
  if (authorization === null || !authorization.startsWith(BEARER_PREFIX)) return false;
  const presentedKey = authorization.slice(BEARER_PREFIX.length);
  return timingSafeEqual(sha256(presentedKey), sha256(apiKey));
}

/**
 * Parses `BOT_GATEWAY_TOP_UP_AMOUNT_IN_CENT`: digits only, from 1 to 20000.
 * Returns `undefined` for a missing or invalid value.
 */
export function parseBotGatewayTopUpAmount(value: string | undefined) {
  if (value === undefined || !/^[0-9]+$/.test(value)) return undefined;
  const amount = Number(value);
  if (amount < TOP_UP_AMOUNT_MIN_IN_CENT || amount > TOP_UP_AMOUNT_MAX_IN_CENT) return undefined;
  return amount;
}

/**
 * The bot gateway API is only available when the key, the federal state and a valid top-up
 * amount are configured. Every request is limited to users of that federal state. An invalid
 * amount turns off only this API, not the chat, and is logged once per process.
 */
export function checkBotGatewayAccess(headers: Headers): BotGatewayAccess {
  const apiKey = env.botGatewayApiKey;
  const federalStateId = env.botGatewayFederalStateId;
  const rawTopUpAmount = env.botGatewayTopUpAmountInCent;
  const topUpAmountInCent = parseBotGatewayTopUpAmount(rawTopUpAmount);

  if (
    rawTopUpAmount !== undefined &&
    topUpAmountInCent === undefined &&
    !invalidTopUpAmountLogged
  ) {
    invalidTopUpAmountLogged = true;
    logError(
      `Bot gateway API is off: BOT_GATEWAY_TOP_UP_AMOUNT_IN_CENT must be an integer from ${TOP_UP_AMOUNT_MIN_IN_CENT} to ${TOP_UP_AMOUNT_MAX_IN_CENT}`,
    );
  }

  if (!apiKey || !federalStateId || topUpAmountInCent === undefined) {
    return { status: 'disabled' };
  }
  if (!isBotGatewayApiKeyValid(headers.get('authorization'), apiKey)) {
    return { status: 'unauthorized' };
  }
  return { status: 'authorized', federalStateId, topUpAmountInCent };
}

/** Response for a request that did not pass `checkBotGatewayAccess`. */
export function botGatewayAccessDeniedResponse(
  access: Exclude<BotGatewayAccess, { status: 'authorized' }>,
) {
  if (access.status === 'disabled') return new Response(null, { status: 404 });
  return Response.json({ error: 'unauthorized' }, { status: 401 });
}

/** Parses a JSON body; returns `undefined` if the body is not valid JSON. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
