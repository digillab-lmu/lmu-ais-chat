import { describe, expect, it } from 'vitest';
import { hasTeacherFeatures } from './teacher-features';

describe('hasTeacherFeatures', () => {
  it('always allows teachers, also without a federal state', () => {
    expect(hasTeacherFeatures({ userRole: 'teacher' })).toBe(true);
    expect(hasTeacherFeatures({ userRole: 'teacher', federalState: null })).toBe(true);
    expect(
      hasTeacherFeatures({
        userRole: 'teacher',
        federalState: { featureToggles: { isTeacherFeaturesForStudentsEnabled: false } },
      }),
    ).toBe(true);
  });

  it('allows students only if their federal state enables it', () => {
    expect(
      hasTeacherFeatures({
        userRole: 'student',
        federalState: { featureToggles: { isTeacherFeaturesForStudentsEnabled: true } },
      }),
    ).toBe(true);
  });

  it.each([
    {
      name: 'toggle false',
      federalState: { featureToggles: { isTeacherFeaturesForStudentsEnabled: false } },
    },
    { name: 'toggle missing', federalState: { featureToggles: {} } },
    { name: 'no feature toggles', federalState: { featureToggles: null } },
    { name: 'federal state null', federalState: null },
    { name: 'federal state missing', federalState: undefined },
  ])('rejects students: $name', ({ federalState }) => {
    expect(hasTeacherFeatures({ userRole: 'student', federalState })).toBe(false);
  });
});
