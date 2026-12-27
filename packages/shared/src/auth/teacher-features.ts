import type { FederalStateFeatureToggles, UserRole } from '@shared/db/schema';

// Kept free of database imports: client components (e.g. the sidebar) use it as well.

export type TeacherFeaturesFederalState = {
  featureToggles?: Pick<FederalStateFeatureToggles, 'isTeacherFeaturesForStudentsEnabled'> | null;
} | null;

/**
 * Teacher features are assistants, learning scenarios, characters and the help chat.
 * Teachers always have them. Students have them only if their federal state enables
 * `isTeacherFeaturesForStudentsEnabled`. The role itself is not changed, so budgets
 * (student vs. teacher price limit) stay as they are.
 */
export function hasTeacherFeatures({
  userRole,
  federalState,
}: {
  userRole: UserRole;
  federalState?: TeacherFeaturesFederalState;
}): boolean {
  if (userRole === 'teacher') return true;
  return federalState?.featureToggles?.isTeacherFeaturesForStudentsEnabled === true;
}
