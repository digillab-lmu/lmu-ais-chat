import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/db/functions/token-points', () => ({
  dbGetLearningScenarioChatUsageInCentByLearningScenarioId: vi.fn(),
  dbGetSharedCharacterChatUsageInCentByCharacterId: vi.fn(),
}));

vi.mock('@shared/users/user-budget-service', () => ({
  getMaxBudgetInCentByUser: vi.fn(),
  getUsedBudgetInCentByUser: vi.fn(),
}));

vi.mock('@shared/db/functions/federal-state', () => ({
  dbGetFederalStateById: vi.fn(),
}));

import { sharedChatHasExpired } from './usage';
import { dbGetFederalStateById } from '@shared/db/functions/federal-state';
import { getMaxBudgetInCentByUser } from '@shared/users/user-budget-service';
import {
  dbGetLearningScenarioChatUsageInCentByLearningScenarioId,
  dbGetSharedCharacterChatUsageInCentByCharacterId,
} from '@shared/db/functions/token-points';
import { type FederalStateModel } from '@shared/federal-states/types';

type TestSharedChatUser = {
  id: string;
  userRole: 'student' | 'teacher';
  federalStateId?: string;
  federalState: FederalStateModel;
};

type TestSharedLearningScenario = {
  id: string;
  startedAt: Date;
  expiredAt: Date;
  maxUsageTimeLimit: number;
  tokenPointsLimit: number;
};

type TestSharedCharacter = TestSharedLearningScenario;

const mockFederalState = (): FederalStateModel =>
  ({
    id: 'state-1',
    teacherPriceLimit: 1000,
    studentPriceLimit: 200,
    createdAt: new Date(),
    mandatoryCertificationTeacher: null,
    chatStorageTime: 120,
    supportContacts: null,
    trainingLink: null,
    featureToggles: {
      isStudentAccessEnabled: true,
      isCharacterEnabled: true,
      isSharedChatEnabled: true,
      isCustomGptEnabled: true,
      isShareTemplateWithSchoolEnabled: true,
      isImageGenerationEnabled: true,
      isWebSearchEnabled: true,
    },
    designConfiguration: null,
    appName: null,
    pictureUrls: null,
    apiKeyId: null,
    hasApiKeyAssigned: false,
  }) as unknown as FederalStateModel;

describe('sharedChatHasExpired', () => {
  const now = new Date('2024-06-01T10:00:00.000Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('manually stopped (manuallyStoppedAt)', () => {
    it('returns true when manuallyStoppedAt is set, even if time limit has not been reached', () => {
      const expiredAt = new Date(now.getTime() + 55 * 60_000); // expires in 55 minutes
      const result = sharedChatHasExpired({
        expiredAt,
        manuallyStoppedAt: new Date(now.getTime() - 1000),
      });
      expect(result).toBe(true);
    });

    it('returns true when manuallyStoppedAt equals now', () => {
      const expiredAt = new Date(now.getTime() + 20 * 60_000); // expires in 20 minutes
      const result = sharedChatHasExpired({
        expiredAt,
        manuallyStoppedAt: now,
      });
      expect(result).toBe(true);
    });
  });

  describe('auto-expiry based on time limit', () => {
    it('returns false when the time limit has not been reached', () => {
      const expiredAt = new Date(now.getTime() + 20 * 60_000); // expires in 20 minutes
      const result = sharedChatHasExpired({
        expiredAt,
      });
      expect(result).toBe(false);
    });

    it('returns true when the time limit has been exceeded', () => {
      const expiredAt = new Date(now.getTime() - 30 * 60_000); // expired 30 minutes ago
      const result = sharedChatHasExpired({
        expiredAt,
      });
      expect(result).toBe(true);
    });

    it('returns true when the time limit has just been reached (0 seconds left)', () => {
      const expiredAt = new Date(now.getTime()); // expired exactly now
      const result = sharedChatHasExpired({
        expiredAt,
      });
      expect(result).toBe(true);
    });
  });
});

describe('coverage for uncovered branches', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('sharedLearningScenarioChatHasReachedTokenPointsLimit returns true for undefined user', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: undefined,
      learningScenario: {
        id: 'scenario-1',
        startedAt: new Date(),
        expiredAt: new Date(new Date().getTime() + 60 * 60_000),
        maxUsageTimeLimit: 60,
        tokenPointsLimit: 10,
      } as TestSharedLearningScenario,
    });

    expect(result).toBe(true);
    expect(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).not.toHaveBeenCalled();
  });

  it('sharedLearningScenarioChatHasReachedTokenPointsLimit evaluates usage when chat has expired', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(50);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: mockUser,
      learningScenario: {
        id: 'scenario-1',
        startedAt: new Date('2024-06-01T08:00:00.000Z'),
        expiredAt: new Date('2024-06-01T09:00:00.000Z'),
        maxUsageTimeLimit: 60,
        tokenPointsLimit: 10,
      } as TestSharedLearningScenario,
    });

    expect(result).toBe(false);
    expect(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).toHaveBeenCalled();
  });

  it('sharedLearningScenarioChatHasReachedTokenPointsLimit handles teacher with usage below limit', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    const mockScenario = {
      id: 'scenario-1',
      startedAt: new Date(),
      expiredAt: new Date(new Date().getTime() + 60 * 60_000),
      maxUsageTimeLimit: 60,
      tokenPointsLimit: 10,
    } satisfies TestSharedLearningScenario;

    vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(50); // below 100 (10% of 1000)
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: mockUser,
      learningScenario: mockScenario,
    });

    expect(result).toBe(false);
    expect(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).toHaveBeenCalledWith({
      learningScenarioId: 'scenario-1',
      userId: mockUser.id,
      expiredAt: mockScenario.expiredAt,
      startedAt: mockScenario.startedAt,
    });
  });

  it('sharedLearningScenarioChatHasReachedTokenPointsLimit handles teacher above limit', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    const mockScenario = {
      id: 'scenario-1',
      startedAt: new Date(),
      expiredAt: new Date(new Date().getTime() + 60 * 60_000),
      maxUsageTimeLimit: 60,
      tokenPointsLimit: 10,
    } satisfies TestSharedLearningScenario;

    vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(150); // above 100
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: mockUser,
      learningScenario: mockScenario,
    });

    expect(result).toBe(true);
  });

  it('sharedCharacterChatHasReachedTokenPointsLimit handles teacher below limit and forwards timestamps', async () => {
    const { sharedCharacterChatHasReachedTokenPointsLimit } = await import('./usage');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    const mockCharacter = {
      id: 'character-1',
      startedAt: new Date(),
      expiredAt: new Date(new Date().getTime() + 60 * 60_000),
      maxUsageTimeLimit: 60,
      tokenPointsLimit: 10,
    } satisfies TestSharedCharacter;

    vi.mocked(dbGetSharedCharacterChatUsageInCentByCharacterId).mockResolvedValue(50);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await sharedCharacterChatHasReachedTokenPointsLimit({
      user: mockUser,
      character: mockCharacter,
    });

    expect(result).toBe(false);
    expect(dbGetSharedCharacterChatUsageInCentByCharacterId).toHaveBeenCalledWith({
      characterId: 'character-1',
      userId: mockUser.id,
      expiredAt: mockCharacter.expiredAt,
      startedAt: mockCharacter.startedAt,
    });
  });

  it('sharedCharacterChatHasReachedTokenPointsLimit evaluates usage when expired', async () => {
    const { sharedCharacterChatHasReachedTokenPointsLimit } = await import('./usage');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    vi.mocked(dbGetSharedCharacterChatUsageInCentByCharacterId).mockResolvedValue(50);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await sharedCharacterChatHasReachedTokenPointsLimit({
      user: mockUser,
      character: {
        id: 'character-1',
        startedAt: new Date('2024-06-01T08:00:00.000Z'),
        expiredAt: new Date('2024-06-01T09:00:00.000Z'),
        maxUsageTimeLimit: 60,
        tokenPointsLimit: 10,
      } as TestSharedCharacter,
    });

    expect(result).toBe(false);
    expect(dbGetSharedCharacterChatUsageInCentByCharacterId).toHaveBeenCalled();
  });

  it('userHasReachedTokenPointsLimit handles exceeding budget', async () => {
    const { userHasReachedTokenPointsLimit } = await import('./usage');
    const { getUsedBudgetInCentByUser } = await import('@shared/users/user-budget-service');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    vi.mocked(getUsedBudgetInCentByUser).mockResolvedValue(1500); // exceeds 1000
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(1000);

    const result = await userHasReachedTokenPointsLimit({
      user: mockUser,
    });

    expect(result).toBe(true);
  });

  it('userHasReachedTokenPointsLimit returns false for undefined user', async () => {
    const { userHasReachedTokenPointsLimit } = await import('./usage');

    const result = await userHasReachedTokenPointsLimit({
      user: undefined,
    });

    expect(result).toBe(false);
  });

  it('userHasReachedTokenPointsLimit returns false when max budget is null', async () => {
    const { userHasReachedTokenPointsLimit } = await import('./usage');
    const { getUsedBudgetInCentByUser } = await import('@shared/users/user-budget-service');

    const mockUser = {
      id: 'user-1',
      userRole: 'teacher' as const,
      federalState: mockFederalState(),
    } satisfies TestSharedChatUser;

    vi.mocked(getUsedBudgetInCentByUser).mockResolvedValue(250);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(null);

    const result = await userHasReachedTokenPointsLimit({
      user: mockUser,
    });

    expect(result).toBe(false);
  });
});

describe('shared chats owned by students', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  const federalStateWithTeacherFeatures = (enabled: boolean): FederalStateModel => ({
    ...mockFederalState(),
    featureToggles: {
      ...mockFederalState().featureToggles,
      isTeacherFeaturesForStudentsEnabled: enabled,
    },
  });

  const databaseFederalState = (enabled: boolean) =>
    federalStateWithTeacherFeatures(enabled) as unknown as Awaited<
      ReturnType<typeof dbGetFederalStateById>
    >;

  // `federalState` stands for the copy in the session. It deliberately carries the opposite
  // toggle value: the decision must follow the database, not the session.
  const studentWithStaleSession = (enabledInDatabase: boolean) =>
    ({
      id: 'student-1',
      userRole: 'student' as const,
      federalStateId: 'state-1',
      federalState: federalStateWithTeacherFeatures(!enabledInDatabase),
    }) satisfies TestSharedChatUser;

  const mockScenario = (): TestSharedLearningScenario => ({
    id: 'scenario-1',
    startedAt: new Date(),
    expiredAt: new Date(new Date().getTime() + 60 * 60_000),
    maxUsageTimeLimit: 60,
    tokenPointsLimit: 10,
  });

  it.each([
    { enabled: true, expected: false },
    { enabled: false, expected: true },
  ])(
    'learning scenario below the limit: reached=$expected when the database says enabled=$enabled',
    async ({ enabled, expected }) => {
      const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

      vi.mocked(dbGetFederalStateById).mockResolvedValue(databaseFederalState(enabled));
      vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(1);
      vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(50);

      const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
        user: studentWithStaleSession(enabled),
        learningScenario: mockScenario(),
      });

      expect(result).toBe(expected);
      expect(dbGetFederalStateById).toHaveBeenCalledWith('state-1');
    },
  );

  it.each([
    { enabled: true, expected: false },
    { enabled: false, expected: true },
  ])(
    'character below the limit: reached=$expected when the database says enabled=$enabled',
    async ({ enabled, expected }) => {
      const { sharedCharacterChatHasReachedTokenPointsLimit } = await import('./usage');

      vi.mocked(dbGetFederalStateById).mockResolvedValue(databaseFederalState(enabled));
      vi.mocked(dbGetSharedCharacterChatUsageInCentByCharacterId).mockResolvedValue(1);
      vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(50);

      const result = await sharedCharacterChatHasReachedTokenPointsLimit({
        user: studentWithStaleSession(enabled),
        character: mockScenario(),
      });

      expect(result).toBe(expected);
      expect(dbGetFederalStateById).toHaveBeenCalledWith('state-1');
    },
  );

  it('student without federal state id has no teacher features and reads no federal state', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');
    const student = {
      id: 'student-1',
      userRole: 'student' as const,
      federalState: federalStateWithTeacherFeatures(true),
    } satisfies TestSharedChatUser;

    vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(1);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(50);

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: student,
      learningScenario: mockScenario(),
    });

    expect(result).toBe(true);
    expect(dbGetFederalStateById).not.toHaveBeenCalled();
  });

  it('student with teacher features is limited by the student budget', async () => {
    const { sharedLearningScenarioChatHasReachedTokenPointsLimit } = await import('./usage');

    vi.mocked(dbGetFederalStateById).mockResolvedValue(databaseFederalState(true));
    // 10 % of a 50 cent budget is 5 cent
    vi.mocked(dbGetLearningScenarioChatUsageInCentByLearningScenarioId).mockResolvedValue(6);
    vi.mocked(getMaxBudgetInCentByUser).mockResolvedValue(50);

    const result = await sharedLearningScenarioChatHasReachedTokenPointsLimit({
      user: studentWithStaleSession(true),
      learningScenario: mockScenario(),
    });

    expect(result).toBe(true);
  });
});
