import { ForbiddenError } from '@shared/error';
import { UserRole } from '@shared/db/schema';
import { dbGetFederalStateById } from '@shared/db/functions/federal-state';
import { UserModel } from './user-model';
import { hasTeacherFeatures, TeacherFeaturesFederalState } from './teacher-features';

type AuthorizedItem = {
  isSchoolShared: boolean;
  isCommunityShared: boolean;
  isGlobal: boolean;
  hasLinkAccess: boolean;
  userId: string | null;
  ownerSchoolIds?: string[];
  suspended: boolean;
};

export function verifyReadAccess<T extends AuthorizedItem>({
  item,
  user,
}: {
  item: T;
  user?: Pick<UserModel, 'id' | 'schoolIds'>;
}) {
  // allow access if shared by link
  if (item.hasLinkAccess && !item.suspended) return;
  // allow access if shared with the community
  if (item.isCommunityShared && !item.suspended) return;
  // allow access if shared globally
  if (item.isGlobal && !item.suspended) return;
  // allow if owner (disregarding the access-level)
  if (item.userId && item.userId === user?.id) return;
  // allow if school-shared
  if (
    item.isSchoolShared &&
    user?.schoolIds &&
    item.ownerSchoolIds?.some((id) => user.schoolIds?.includes(id)) &&
    !item.suspended
  )
    return;

  throw new ForbiddenError('Not authorized for read access');
}

export function verifyWriteAccess<T extends AuthorizedItem>({
  item,
  user,
}: {
  item: T;
  user?: Pick<UserModel, 'id'>;
}) {
  // allow if owner (disregarding the access-level)
  if (item.userId && item.userId === user?.id) return;

  throw new ForbiddenError('Not authorized for write access');
}

export function verifySuspensionState<T extends Pick<AuthorizedItem, 'suspended'>>({
  item,
}: {
  item: T;
}) {
  if (item.suspended) {
    throw new ForbiddenError('Cannot perform this action: item is suspended');
  }
}

export function filterReadableCustomChats<T extends AuthorizedItem>({
  items,
  user,
}: {
  items: T[];
  user?: Pick<UserModel, 'id' | 'schoolIds'>;
}) {
  return items.filter((item) => {
    try {
      verifyReadAccess({ item, user });
      return true;
    } catch (error) {
      if (error instanceof ForbiddenError) {
        return false;
      }
      throw error;
    }
  });
}

export function filterCommunitySharedByAssociatedSchool<
  T extends Pick<AuthorizedItem, 'ownerSchoolIds'>,
>({ items, user }: { items: T[]; user: Pick<UserModel, 'schoolIds'> }) {
  if (user.schoolIds.length === 0) {
    return [];
  }

  return items.filter((item) =>
    item.ownerSchoolIds?.some((schoolId) => user.schoolIds.includes(schoolId)),
  );
}

export function requireTeacherRole(userRole: UserRole) {
  // allow teacher role
  if (userRole === 'teacher') return;

  throw new ForbiddenError('Only teachers are allowed ');
}

/** Like `requireTeacherRole`, but also lets students through if their federal state allows it. */
export function requireTeacherFeatures(params: {
  userRole: UserRole;
  federalState?: TeacherFeaturesFederalState;
}) {
  if (hasTeacherFeatures(params)) return;

  throw new ForbiddenError('Only teachers are allowed ');
}

export type TeacherFeaturesFederalStateId = { federalStateId?: string | null };
type TeacherFeaturesUser = Pick<UserModel, 'userRole'> & TeacherFeaturesFederalStateId;

/**
 * For callers that only know the user, not the federal state: loads the federal state for
 * students. A student without a federal state id has no teacher features.
 */
export async function userHasTeacherFeatures(user: TeacherFeaturesUser): Promise<boolean> {
  if (user.userRole === 'teacher') return true;
  if (!user.federalStateId) return false;

  const federalState = await dbGetFederalStateById(user.federalStateId);
  return hasTeacherFeatures({ userRole: user.userRole, federalState });
}

/** Like `requireTeacherFeatures`, for callers that only know the user. */
export async function requireTeacherFeaturesForUser(user: TeacherFeaturesUser) {
  if (await userHasTeacherFeatures(user)) return;

  throw new ForbiddenError('Only teachers are allowed ');
}
