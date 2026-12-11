import { env } from '@/env';
import { createHash, timingSafeEqual } from 'node:crypto';

const BEARER_PREFIX = 'Bearer ';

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
 * The bot gateway API is only available when the key, the federal state and the top-up
 * amount are configured. Every request is limited to users of that federal state.
 */
export function checkBotGatewayAccess(headers: Headers): BotGatewayAccess {
  const apiKey = env.botGatewayApiKey;
  const federalStateId = env.botGatewayFederalStateId;
  const topUpAmountInCent = env.botGatewayTopUpAmountInCent;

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
