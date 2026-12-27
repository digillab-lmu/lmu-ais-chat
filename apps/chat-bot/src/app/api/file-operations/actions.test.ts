import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, NotFoundError } from '@shared/error';

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  dbVerifyFileOwnership: vi.fn(),
  dbGetFilesInIds: vi.fn(),
  getReadOnlySignedUrl: vi.fn(),
}));

vi.mock('@/auth/requireAuth', () => ({ requireAuth: mocks.requireAuth }));
vi.mock('@shared/db/functions/files', () => ({
  dbVerifyFileOwnership: mocks.dbVerifyFileOwnership,
  dbGetFilesInIds: mocks.dbGetFilesInIds,
}));
vi.mock('@shared/s3', () => ({ getReadOnlySignedUrl: mocks.getReadOnlySignedUrl }));

import { getReadOnlySignedUrlAction } from './actions';

function mockFile(type: string) {
  mocks.dbGetFilesInIds.mockResolvedValue([{ id: 'file_1', name: 'datei', type }]);
}

describe('getReadOnlySignedUrlAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuth.mockResolvedValue({ user: { id: 'user-1' } });
    mocks.dbVerifyFileOwnership.mockResolvedValue(true);
    mocks.getReadOnlySignedUrl.mockResolvedValue('https://example.invalid/signed');
  });

  it('signs images inline with their MIME type', async () => {
    mockFile('image/png');

    await getReadOnlySignedUrlAction({ key: 'message_attachments/file_1' });

    expect(mocks.dbVerifyFileOwnership).toHaveBeenCalledWith({
      fileId: 'file_1',
      userId: 'user-1',
    });
    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledWith({
      key: 'message_attachments/file_1',
      contentType: 'image/png',
      attachment: false,
    });
  });

  it('signs other files as a download', async () => {
    mockFile('pdf');

    await getReadOnlySignedUrlAction({ key: 'message_attachments/file_1' });

    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledWith({
      key: 'message_attachments/file_1',
      contentType: 'application/pdf',
      attachment: true,
    });
  });

  it('ignores content type, disposition and lifetime sent by the client', async () => {
    mockFile('html');

    await getReadOnlySignedUrlAction({
      key: 'message_attachments/file_1',
      contentType: 'text/html',
      attachment: false,
      options: { expiresIn: 604800 },
    } as Parameters<typeof getReadOnlySignedUrlAction>[0]);

    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledWith({
      key: 'message_attachments/file_1',
      contentType: 'application/octet-stream',
      attachment: true,
    });
  });

  it('rejects keys outside the message attachments', async () => {
    await expect(getReadOnlySignedUrlAction({ key: 'whitelabels/logo' })).rejects.toThrow(
      ForbiddenError,
    );
    await expect(getReadOnlySignedUrlAction({ key: '' })).rejects.toThrow(ForbiddenError);
    expect(mocks.getReadOnlySignedUrl).not.toHaveBeenCalled();
  });

  it('rejects files of other users', async () => {
    mocks.dbVerifyFileOwnership.mockResolvedValue(false);

    await expect(getReadOnlySignedUrlAction({ key: 'message_attachments/file_1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(mocks.getReadOnlySignedUrl).not.toHaveBeenCalled();
  });

  it('fails when the file record is missing', async () => {
    mocks.dbGetFilesInIds.mockResolvedValue([]);

    await expect(getReadOnlySignedUrlAction({ key: 'message_attachments/file_1' })).rejects.toThrow(
      NotFoundError,
    );
    expect(mocks.getReadOnlySignedUrl).not.toHaveBeenCalled();
  });
});
