import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_CONTENT_TYPES,
  FALLBACK_ATTACHMENT_CONTENT_TYPE,
  getAttachmentContentType,
} from './content-type';

describe('getAttachmentContentType', () => {
  it('maps stored file extensions to MIME types', () => {
    expect(getAttachmentContentType('pdf')).toBe('application/pdf');
    expect(getAttachmentContentType('md')).toBe('text/markdown');
    expect(getAttachmentContentType('docx')).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(getAttachmentContentType('jpg')).toBe('image/jpeg');
    expect(getAttachmentContentType('png')).toBe('image/png');
  });

  it('ignores case and surrounding whitespace of an extension', () => {
    expect(getAttachmentContentType(' PDF ')).toBe('application/pdf');
  });

  it('stores formats a browser would render as a document as a download', () => {
    for (const type of [
      'html',
      'htm',
      'svg',
      'text/html',
      'image/svg+xml',
      'TEXT/HTML; charset=utf-8',
    ]) {
      expect(getAttachmentContentType(type)).toBe(FALLBACK_ATTACHMENT_CONTENT_TYPE);
    }
  });

  it('keeps other MIME types, as stored for generated images', () => {
    expect(getAttachmentContentType('image/png')).toBe('image/png');
    expect(getAttachmentContentType('Image/WEBP')).toBe('image/webp');
  });

  it('falls back to application/octet-stream for unknown or empty values', () => {
    expect(getAttachmentContentType('exe')).toBe(FALLBACK_ATTACHMENT_CONTENT_TYPE);
    expect(getAttachmentContentType('constructor')).toBe(FALLBACK_ATTACHMENT_CONTENT_TYPE);
    expect(getAttachmentContentType('')).toBe(FALLBACK_ATTACHMENT_CONTENT_TYPE);
  });

  it('only maps to values RustFS can parse as a MIME type', () => {
    for (const contentType of ATTACHMENT_CONTENT_TYPES.values()) {
      expect(contentType).toMatch(/^[a-z]+\/[a-z0-9.+-]+$/);
    }
  });
});
