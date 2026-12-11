import { handleErrorInRoute } from '@/error/handle-error-in-route';
import {
  botGatewayAccessDeniedResponse,
  checkBotGatewayAccess,
  readJsonBody,
} from '@/utils/bot-gateway-auth';
import { botGatewayTopUpRequestSchema } from '@shared/bot-gateway/bot-gateway';
import { topUpBotGatewayUser } from '@shared/bot-gateway/bot-gateway-service';
import { logInfo, logWarning } from '@shared/logging';
import { NextRequest } from 'next/server';

const ERROR_STATUS = {
  unknown_user: 404,
  forbidden: 403,
  code_conflict: 409,
} as const;

// POST /api/v1/bot-gateway/top-up
export async function POST(request: NextRequest) {
  const access = checkBotGatewayAccess(request.headers);
  if (access.status !== 'authorized') return botGatewayAccessDeniedResponse(access);

  const parsed = botGatewayTopUpRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return Response.json({ error: 'invalid_request' }, { status: 400 });

  try {
    const result = await topUpBotGatewayUser({
      ...parsed.data,
      increaseAmount: access.topUpAmountInCent,
      federalStateId: access.federalStateId,
    });

    const logContext = {
      requestId: parsed.data.requestId,
      userId: parsed.data.userId,
      increaseAmount: access.topUpAmountInCent,
      status: result.status,
    };
    if (result.status === 'applied') logInfo('Bot gateway top-up applied', logContext);
    if (result.status === 'code_conflict') {
      logWarning('Bot gateway top-up conflicts with an existing voucher', logContext);
    }

    if (result.status === 'applied' || result.status === 'already_applied') {
      return Response.json(result, { status: result.status === 'applied' ? 201 : 200 });
    }
    return Response.json({ error: result.status }, { status: ERROR_STATUS[result.status] });
  } catch (error) {
    return handleErrorInRoute(error);
  }
}
