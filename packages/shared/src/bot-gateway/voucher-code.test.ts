import { describe, expect, it } from 'vitest';
import { revokeVoucherSchema } from '@shared/vouchers/voucher';
import { deriveBotGatewayVoucherCode } from './voucher-code';

const REQUEST_ID = '6f1c2a3e-8a4b-4c5d-9e6f-7a8b9c0d1e2f';

describe('deriveBotGatewayVoucherCode', () => {
  it('returns 16 characters from 0-9 and A-Z', () => {
    expect(deriveBotGatewayVoucherCode(REQUEST_ID)).toMatch(/^[0-9A-Z]{16}$/);
  });

  it('has the format of admin-created codes', () => {
    const code = deriveBotGatewayVoucherCode(REQUEST_ID);
    expect(revokeVoucherSchema.safeParse({ code, revoked: true, updateReason: 'x' }).success).toBe(
      true,
    );
  });

  it('is deterministic and ignores the case of the request id', () => {
    expect(deriveBotGatewayVoucherCode(REQUEST_ID)).toBe(deriveBotGatewayVoucherCode(REQUEST_ID));
    expect(deriveBotGatewayVoucherCode(REQUEST_ID.toUpperCase())).toBe(
      deriveBotGatewayVoucherCode(REQUEST_ID),
    );
  });

  it('differs between request ids', () => {
    const codes = new Set(
      Array.from({ length: 1000 }, (_, i) =>
        deriveBotGatewayVoucherCode(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`),
      ),
    );
    expect(codes.size).toBe(1000);
  });
});
