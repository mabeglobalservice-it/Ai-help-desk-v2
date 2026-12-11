import { join } from 'path';

// Anciennes pièces jointes, écrites sur disque avant le stockage en base :
// relues ici si elles existent encore, sinon signalées comme introuvables.
export const LEGACY_ATTACHMENTS_ROOT = join(
  process.cwd(),
  'uploads',
  'tickets',
);

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
];

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, index) => buffer[offset + index] === byte);

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

// Le type MIME annoncé vient du navigateur, donc de l'utilisateur : le
// début du fichier doit correspondre au type déclaré (signature binaire),
// et un fichier texte ne doit pas contenir d'octet nul.
export function contentMatchesMimeType(
  buffer: Buffer,
  mimeType: string,
): boolean {
  switch (mimeType) {
    case 'image/jpeg':
      return startsWith(buffer, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(
        buffer,
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      );
    case 'image/gif':
      return startsWith(buffer, [0x47, 0x49, 0x46, 0x38]);
    case 'image/webp':
      return (
        startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
      );
    case 'application/pdf':
      return startsWith(buffer, [0x25, 0x50, 0x44, 0x46]);
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return startsWith(buffer, ZIP);
    case 'application/msword':
    case 'application/vnd.ms-excel':
      return startsWith(buffer, OLE);
    case 'text/plain':
    case 'text/csv':
      return !buffer.subarray(0, 64 * 1024).includes(0);
    default:
      return false;
  }
}
