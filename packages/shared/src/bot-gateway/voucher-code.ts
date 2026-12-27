import { createHash } from 'node:crypto';

const VOUCHER_CODE_LENGTH = 16;
const VOUCHER_CODE_RADIX = 36;

/**
 * Derives the voucher code of a bot gateway top-up from its request id.
 *
 * The same request id always yields the same code, and `voucher.code` is unique,
 * so a repeated request cannot add a second voucher. The code has the format of
 * admin-created codes: 16 characters from 0-9 and A-Z.
 */
export function deriveBotGatewayVoucherCode(requestId: string): string {
  const digest = createHash('sha256')
    .update(`bot-gateway-top-up:${requestId.toLowerCase()}`)
    .digest('hex');
  const codeSpace = BigInt(VOUCHER_CODE_RADIX) ** BigInt(VOUCHER_CODE_LENGTH);
  const value = BigInt(`0x${digest}`) % codeSpace;
  return value.toString(VOUCHER_CODE_RADIX).toUpperCase().padStart(VOUCHER_CODE_LENGTH, '0');
}
