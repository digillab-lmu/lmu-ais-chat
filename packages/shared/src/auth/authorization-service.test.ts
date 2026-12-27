import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@shared/db/functions/federal-state', () => ({
  dbGetFederalStateById: vi.fn(),
}));

import { dbGetFederalStateById } from '@shared/db/functions/federal-state';
import { ForbiddenError } from '@shared/error';
import {
  requireTeacherFeatures,
  requireTeacherFeaturesForUser,
  userHasTeacherFeatures,
} from './authorization-service';

const federalStateWith = (isTeacherFeaturesForStudentsEnabled: boolean | undefined) =>
  ({
    id: 'state-1',
    featureToggles: { isTeacherFeaturesForStudentsEnabled },
  }) as unknown as Awaited<ReturnType<typeof dbGetFederalStateById>>;

describe('teacher features', () => {
  beforeEach(() => {
    vi.mocked(dbGetFederalStateById).mockReset();
  });

  describe('userHasTeacherFeatures', () => {
    it('allows teachers without reading the federal state', async () => {
      await expect(userHasTeacherFeatures({ userRole: 'teacher' })).resolves.toBe(true);
      expect(dbGetFederalStateById).not.toHaveBeenCalled();
    });

    it('allows students whose federal state enables teacher features', async () => {
      vi.mocked(dbGetFederalStateById).mockResolvedValue(federalStateWith(true));

      await expect(
        userHasTeacherFeatures({ userRole: 'student', federalStateId: 'state-1' }),
      ).resolves.toBe(true);
      expect(dbGetFederalStateById).toHaveBeenCalledWith('state-1');
    });

    it.each([
      { name: 'toggle off', value: federalStateWith(false) },
      { name: 'toggle not set', value: federalStateWith(undefined) },
      { name: 'federal state not found', value: undefined },
    ])('rejects students: $name', async ({ value }) => {
      vi.mocked(dbGetFederalStateById).mockResolvedValue(value);

      await expect(
        userHasTeacherFeatures({ userRole: 'student', federalStateId: 'state-1' }),
      ).resolves.toBe(false);
    });

    it.each([{ federalStateId: undefined }, { federalStateId: null }, { federalStateId: '' }])(
      'rejects students without federal state id ($federalStateId) without reading the database',
      async ({ federalStateId }) => {
        await expect(userHasTeacherFeatures({ userRole: 'student', federalStateId })).resolves.toBe(
          false,
        );
        expect(dbGetFederalStateById).not.toHaveBeenCalled();
      },
    );
  });

  describe('requireTeacherFeaturesForUser', () => {
    it('throws ForbiddenError for students without teacher features', async () => {
      vi.mocked(dbGetFederalStateById).mockResolvedValue(federalStateWith(false));

      await expect(
        requireTeacherFeaturesForUser({ userRole: 'student', federalStateId: 'state-1' }),
      ).rejects.toThrow(ForbiddenError);
    });

    it('passes for students with teacher features and for teachers', async () => {
      vi.mocked(dbGetFederalStateById).mockResolvedValue(federalStateWith(true));

      await expect(
        requireTeacherFeaturesForUser({ userRole: 'student', federalStateId: 'state-1' }),
      ).resolves.toBeUndefined();
      await expect(requireTeacherFeaturesForUser({ userRole: 'teacher' })).resolves.toBeUndefined();
    });
  });

  describe('requireTeacherFeatures', () => {
    it('uses the given federal state', () => {
      expect(() =>
        requireTeacherFeatures({
          userRole: 'student',
          federalState: { featureToggles: { isTeacherFeaturesForStudentsEnabled: true } },
        }),
      ).not.toThrow();
      expect(() =>
        requireTeacherFeatures({
          userRole: 'student',
          federalState: { featureToggles: { isTeacherFeaturesForStudentsEnabled: false } },
        }),
      ).toThrow(ForbiddenError);
      expect(() => requireTeacherFeatures({ userRole: 'teacher' })).not.toThrow();
    });
  });
});
