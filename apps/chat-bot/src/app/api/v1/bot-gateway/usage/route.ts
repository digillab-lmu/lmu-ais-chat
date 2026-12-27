import { handleErrorInRoute } from '@/error/handle-error-in-route';
import {
  botGatewayAccessDeniedResponse,
  checkBotGatewayAccess,
  readJsonBody,
} from '@/utils/bot-gateway-auth';
import { botGatewayUsageRequestSchema } from '@shared/bot-gateway/bot-gateway';
import { getBotGatewayUsage } from '@shared/bot-gateway/bot-gateway-service';
import { NextRequest } from 'next/server';

// POST /api/v1/bot-gateway/usage
export async function POST(request: NextRequest) {
  const access = checkBotGatewayAccess(request.headers);
  if (access.status !== 'authorized') return botGatewayAccessDeniedResponse(access);

  const parsed = botGatewayUsageRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return Response.json({ error: 'invalid_request' }, { status: 400 });

  try {
    const usage = await getBotGatewayUsage({
      userIds: parsed.data.userIds,
      federalStateId: access.federalStateId,
    });
    return Response.json(usage);
  } catch (error) {
    return handleErrorInRoute(error);
  }
}
