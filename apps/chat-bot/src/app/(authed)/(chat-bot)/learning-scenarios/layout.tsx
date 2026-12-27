import { requireAuth } from '@/auth/requireAuth';
import { notFound } from 'next/navigation';
import { userHasTeacherFeatures } from '@shared/auth/authorization-service';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAuth();

  // Reads the federal state from the database (cached), not from the session, so switching
  // the toggle takes effect without a new login.
  if (!(await userHasTeacherFeatures(user))) {
    notFound();
  }

  return <>{children}</>;
}
