import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/db/functions/token-points', () => ({
  dbGetLearningScenarioUsageInCentByUserId: vi.fn(),
  dbGetCharacterSharedChatsUsageInCentByUserId: vi.fn(),
  dbGetChatsUsageInCentByUserId: vi.fn(),
}));

vi.mock('@shared/db/functions/voucher', () => ({
  dbGetCreditIncreaseForCurrentMonth: vi.fn(),
}));

import {
  dbGetCharacterSharedChatsUsageInCentByUserId,
  dbGetChatsUsageInCentByUserId,
  dbGetLearningScenarioUsageInCentByUserId,
} from '@shared/db/functions/token-points';
import { getUsedBudgetInCentByUser } from './user-budget-service';

describe('getUsedBudgetInCentByUser', () => {
  beforeEach(() => {
    vi.mocked(dbGetLearningScenarioUsageInCentByUserId).mockResolvedValue(3);
    vi.mocked(dbGetCharacterSharedChatsUsageInCentByUserId).mockResolvedValue(5);
    vi.mocked(dbGetChatsUsageInCentByUserId).mockResolvedValue(7);
  });

  it.each(['student', 'teacher'] as const)(
    'counts shared learning scenario usage for %s',
    async (userRole) => {
      await expect(getUsedBudgetInCentByUser({ user: { id: 'user-1', userRole } })).resolves.toBe(
        15,
      );
      expect(dbGetLearningScenarioUsageInCentByUserId).toHaveBeenCalledWith({ userId: 'user-1' });
    },
  );
});
