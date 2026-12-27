import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getReadOnlySignedUrl: vi.fn(),
}));

vi.mock('@shared/s3', () => ({ getReadOnlySignedUrl: mocks.getReadOnlySignedUrl }));

import { serializeMessages } from './serialize-messages';

describe('serializeMessages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getReadOnlySignedUrl.mockResolvedValue('https://example.invalid/signed');
  });

  it('signs image links with a MIME type, not the stored file extension', async () => {
    await serializeMessages({
      messages: [{ id: 'm1', role: 'user', content: 'Bild' }],
      fileMapping: new Map([
        [
          'm1',
          [
            { id: 'file_upload', name: 'foto.png', type: 'png' },
            { id: 'file_generated', name: 'generated_image_1.png', type: 'image/png' },
            { id: 'file_doc', name: 'text.pdf', type: 'pdf' },
          ],
        ],
      ]),
    });

    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledTimes(2);
    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'message_attachments/file_upload', contentType: 'image/png' }),
    );
    expect(mocks.getReadOnlySignedUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'message_attachments/file_generated',
        contentType: 'image/png',
      }),
    );
  });
});
