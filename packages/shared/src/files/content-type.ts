/**
 * Content types for message attachments.
 *
 * The app tracks attachments by their file extension (`pdf`, `png`, ...), but S3 stores and
 * serves a Content-Type header. RustFS 1.1 drops a stored value it cannot parse as a MIME type
 * (such as `pdf`) and logs an error on every download, so attachments are stored with a real
 * MIME type instead.
 *
 * Formats a browser would open as a document (HTML, SVG) are stored as `application/octet-stream`,
 * so these attachments download by default instead of opening in the browser.
 */

export const FALLBACK_ATTACHMENT_CONTENT_TYPE = 'application/octet-stream';

/** One entry per extension the chat accepts (see `SUPPORTED_FILE_EXTENSIONS` in the chat-bot app). */
export const ATTACHMENT_CONTENT_TYPES: ReadonlyMap<string, string> = new Map([
  ['csv', 'text/csv'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['htm', FALLBACK_ATTACHMENT_CONTENT_TYPE],
  ['html', FALLBACK_ATTACHMENT_CONTENT_TYPE],
  ['md', 'text/markdown'],
  ['odp', 'application/vnd.oasis.opendocument.presentation'],
  ['ods', 'application/vnd.oasis.opendocument.spreadsheet'],
  ['odt', 'application/vnd.oasis.opendocument.text'],
  ['pdf', 'application/pdf'],
  ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['tex', 'application/x-tex'],
  ['txt', 'text/plain'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['jpeg', 'image/jpeg'],
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['svg', FALLBACK_ATTACHMENT_CONTENT_TYPE],
  ['webp', 'image/webp'],
]);

const ACTIVE_CONTENT_TYPES = new Set(['text/html', 'application/xhtml+xml', 'image/svg+xml']);

/**
 * Returns the MIME type to store and serve for an attachment.
 *
 * @param type - A file extension as stored in the files table (`pdf`), or a MIME type
 * (`image/png`, used for generated images), which is kept unless it is HTML or SVG.
 */
export function getAttachmentContentType(type: string): string {
  const normalized = type.trim().toLowerCase();
  if (normalized.includes('/')) {
    const essence = normalized.split(';')[0]?.trim() ?? '';
    return ACTIVE_CONTENT_TYPES.has(essence) ? FALLBACK_ATTACHMENT_CONTENT_TYPE : normalized;
  }
  return ATTACHMENT_CONTENT_TYPES.get(normalized) ?? FALLBACK_ATTACHMENT_CONTENT_TYPE;
}
