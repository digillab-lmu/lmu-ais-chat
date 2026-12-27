import { describe, expect, it } from 'vitest';
import { ATTACHMENT_CONTENT_TYPES } from '@shared/files/content-type';
import { SUPPORTED_FILE_EXTENSIONS } from './const';

describe('SUPPORTED_FILE_EXTENSIONS', () => {
  it('has a stored content type for every accepted extension', () => {
    const missing = SUPPORTED_FILE_EXTENSIONS.filter((ext) => !ATTACHMENT_CONTENT_TYPES.has(ext));
    expect(missing).toEqual([]);
  });
});
