import { and, eq, gt, inArray, sql, sum } from 'drizzle-orm';
import { db } from '..';
import { VoucherInsertModel, VoucherTable, VoucherUpdateModel } from '../schema';

export async function dbGetCreditIncreaseForCurrentMonth(userId: string) {
  const [result] = await db
    .select({
      totalPriceLimit: sum(VoucherTable.increaseAmount),
    })
    .from(VoucherTable)
    .where(
      and(
        eq(VoucherTable.status, 'redeemed'),
        eq(VoucherTable.redeemedBy, userId),
        gt(
          sql`date_trunc('month', redeemed_at) + make_interval(months:=duration_months)`,
          sql`now()`,
        ),
      ),
    );

  return Number(result?.totalPriceLimit ?? 0);
}

/**
 * Same as `dbGetCreditIncreaseForCurrentMonth`, for many users in one query.
 * Users without an active bonus are not part of the result.
 */
export async function dbGetCreditIncreaseForCurrentMonthByUserIds(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, number>();

  const rows = await db
    .select({
      userId: VoucherTable.redeemedBy,
      totalPriceLimit: sum(VoucherTable.increaseAmount),
    })
    .from(VoucherTable)
    .where(
      and(
        eq(VoucherTable.status, 'redeemed'),
        inArray(VoucherTable.redeemedBy, userIds),
        gt(
          sql`date_trunc('month', redeemed_at) + make_interval(months:=duration_months)`,
          sql`now()`,
        ),
      ),
    )
    .groupBy(VoucherTable.redeemedBy);

  const result = new Map<string, number>();
  for (const row of rows) {
    if (row.userId !== null) result.set(row.userId, Number(row.totalPriceLimit ?? 0));
  }
  return result;
}

/**
 * Inserts a voucher that is already redeemed by `redeemedBy`, with the redemption time
 * taken from the database clock (the same clock the bonus window uses).
 * Returns `undefined` if a voucher with the same code already exists.
 */
export async function dbInsertRedeemedVoucher(
  voucher: Omit<
    typeof VoucherTable.$inferInsert,
    'id' | 'status' | 'redeemedAt' | 'validUntil' | 'createdAt' | 'updatedAt' | 'updatedBy'
  > & { redeemedBy: string },
) {
  const [inserted] = await db
    .insert(VoucherTable)
    .values({
      ...voucher,
      status: 'redeemed',
      redeemedAt: sql`now()`,
      validUntil: sql`now()`,
    })
    .onConflictDoNothing({ target: VoucherTable.code })
    .returning();
  return inserted;
}

export async function dbInsertVouchers(vouchers: VoucherInsertModel[]) {
  return await db.insert(VoucherTable).values(vouchers).returning();
}

export async function dbGetVouchersByFederalStateId(federalStateId: string) {
  return await db
    .select()
    .from(VoucherTable)
    .where(and(eq(VoucherTable.federalStateId, federalStateId)));
}

export async function dbGetVoucherByCode(code: string) {
  const [result] = await db.select().from(VoucherTable).where(eq(VoucherTable.code, code)).limit(1);
  return result;
}

export async function dbUpdateVoucher(voucher: VoucherUpdateModel) {
  const [result] = await db
    .update(VoucherTable)
    .set(voucher)
    .where(eq(VoucherTable.id, voucher.id))
    .returning();
  return result;
}

export async function dbRedeemVoucher({
  code,
  userId,
  federalStateId,
}: {
  code: string;
  userId: string;
  federalStateId: string;
}) {
  const [result] = await db
    .update(VoucherTable)
    .set({ status: 'redeemed', redeemedBy: userId, redeemedAt: new Date() })
    .where(
      and(
        eq(VoucherTable.code, code),
        eq(VoucherTable.status, 'created'),
        eq(VoucherTable.federalStateId, federalStateId),
        gt(VoucherTable.validUntil, sql`now()`),
      ),
    )
    .returning();
  return result;
}
