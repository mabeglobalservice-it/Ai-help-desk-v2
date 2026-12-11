import { contentMatchesMimeType } from './attachments.constants';

describe('contentMatchesMimeType', () => {
  it('accepte un vrai PNG et un vrai PDF', () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ]);
    expect(contentMatchesMimeType(png, 'image/png')).toBe(true);
    expect(
      contentMatchesMimeType(Buffer.from('%PDF-1.7'), 'application/pdf'),
    ).toBe(true);
  });

  it('refuse un fichier dont le contenu ne correspond pas au type annoncé', () => {
    expect(contentMatchesMimeType(Buffer.from('<html>'), 'image/png')).toBe(
      false,
    );
    expect(
      contentMatchesMimeType(Buffer.from('MZ\x90\x00'), 'application/pdf'),
    ).toBe(false);
  });

  it('refuse un fichier texte contenant des octets binaires', () => {
    expect(contentMatchesMimeType(Buffer.from('a,b\n1,2'), 'text/csv')).toBe(
      true,
    );
    expect(
      contentMatchesMimeType(Buffer.from([0x61, 0x00, 0x62]), 'text/plain'),
    ).toBe(false);
  });

  it('refuse un type non prévu', () => {
    expect(contentMatchesMimeType(Buffer.from('x'), 'application/zip')).toBe(
      false,
    );
  });
});
