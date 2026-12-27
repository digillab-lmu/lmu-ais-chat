'use server';

import { requireAuth } from '@/auth/requireAuth';
import { dbGetFilesInIds, dbVerifyFileOwnership } from '@shared/db/functions/files';
import { ForbiddenError, NotFoundError } from '@shared/error';
import { getAttachmentContentType } from '@shared/files/content-type';
import { getReadOnlySignedUrl } from '@shared/s3';

const MESSAGE_ATTACHMENTS_PREFIX = 'message_attachments/';

/**
 * Signed URL for one of the user's own message attachments.
 *
 * Content type, disposition and lifetime are derived from the stored file instead of being taken
 * from the client: images open inline, other files download, and the URL uses the default lifetime.
 */
export async function getReadOnlySignedUrlAction({ key }: { key: string }) {
  const { user } = await requireAuth();

  if (!key.startsWith(MESSAGE_ATTACHMENTS_PREFIX)) {
    // Only message_attachments keys are allowed from client actions
    throw new ForbiddenError('Not authorized to access this resource');
  }

  const fileId = key.slice(MESSAGE_ATTACHMENTS_PREFIX.length);
  const isOwner = await dbVerifyFileOwnership({ fileId, userId: user.id });
  if (!isOwner) {
    throw new ForbiddenError('Not authorized to access this file');
  }

  const [file] = await dbGetFilesInIds([fileId]);
  if (!file) {
    throw new NotFoundError('File not found');
  }

  const contentType = getAttachmentContentType(file.type);
  return getReadOnlySignedUrl({
    key,
    contentType,
    attachment: !contentType.startsWith('image/'),
  });
}
