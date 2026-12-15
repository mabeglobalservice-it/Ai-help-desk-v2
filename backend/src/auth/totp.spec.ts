import {
  base32Decode,
  base32Encode,
  buildOtpauthUri,
  currentTotpStep,
  formatSecretForDisplay,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp';
import {
  decryptMfaSecret,
  deriveMfaEncryptionKey,
  encryptMfaSecret,
} from './mfa-crypto';

// RFC 6238, annexe B : clé ASCII « 12345678901234567890 », SHA-1. Les
// valeurs de référence ont 8 chiffres ; les 6 derniers donnent le code à
// 6 chiffres des applications d'authentification.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));
const RFC_VECTORS: Array<[number, string]> = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('TOTP (RFC 6238)', () => {
  it.each(RFC_VECTORS)(
    'donne le code de référence à t=%i',
    (seconds, expected) => {
      const step = Math.floor(seconds / 30);
      expect(generateTotpCode(RFC_SECRET, step, 8)).toBe(expected);
      expect(generateTotpCode(RFC_SECRET, step)).toBe(expected.slice(-6));
    },
  );

  it('encode et décode le base32 sans perte', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 42]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('accepte la clé tapée en minuscules, avec espaces', () => {
    expect(base32Decode('mzxw 6ytb oi')).toEqual(Buffer.from('foobar'));
  });

  it('génère une clé de 160 bits', () => {
    const secret = generateTotpSecret();
    expect(base32Decode(secret)).toHaveLength(20);
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  });

  it('accepte le code du moment et ceux à ±30 secondes, pas au-delà', () => {
    const nowMs = 1_765_000_000_000;
    const step = currentTotpStep(nowMs);
    for (const delta of [-1, 0, 1]) {
      const code = generateTotpCode(RFC_SECRET, step + delta);
      expect(verifyTotpCode(RFC_SECRET, code, { nowMs })).toBe(step + delta);
    }
    const tooOld = generateTotpCode(RFC_SECRET, step - 2);
    expect(verifyTotpCode(RFC_SECRET, tooOld, { nowMs })).toBeNull();
  });

  it('refuse un code déjà utilisé (même pas ou plus ancien)', () => {
    const nowMs = 1_765_000_000_000;
    const step = currentTotpStep(nowMs);
    const code = generateTotpCode(RFC_SECRET, step);
    expect(
      verifyTotpCode(RFC_SECRET, code, { nowMs, lastUsedStep: step }),
    ).toBeNull();
  });

  it('refuse ce qui ne fait pas 6 chiffres', () => {
    expect(verifyTotpCode(RFC_SECRET, '12345')).toBeNull();
    expect(verifyTotpCode(RFC_SECRET, 'abcdef')).toBeNull();
  });

  it('construit le lien otpauth lu par les applications', () => {
    const uri = buildOtpauthUri('ABCDEFGH', 'admin@exemple.ca', 'AI Help Desk');
    expect(uri).toMatch(
      /^otpauth:\/\/totp\/AI%20Help%20Desk%3Aadmin%40exemple\.ca\?/,
    );
    const params = new URL(uri.replace('otpauth://', 'https://')).searchParams;
    expect(params.get('secret')).toBe('ABCDEFGH');
    expect(params.get('issuer')).toBe('AI Help Desk');
    expect(params.get('digits')).toBe('6');
    expect(params.get('period')).toBe('30');
  });

  it('affiche la clé par groupes de 4', () => {
    expect(formatSecretForDisplay('ABCDEFGHIJ')).toBe('ABCD EFGH IJ');
  });
});

describe('codes de secours', () => {
  it('génère 10 codes XXXX-XXXX distincts sans caractères ambigus', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    }
  });

  it('tolère minuscules, espaces et tirets à la saisie', () => {
    expect(normalizeRecoveryCode(' abcd - efgh ')).toBe('ABCDEFGH');
  });
});

describe('chiffrement de la clé', () => {
  const key = deriveMfaEncryptionKey(
    'une-cle-de-chiffrement-de-test-assez-longue',
    'jwt',
  );

  it('chiffre et déchiffre sans perte, avec un résultat différent à chaque fois', () => {
    const a = encryptMfaSecret('JBSWY3DPEHPK3PXP', key);
    const b = encryptMfaSecret('JBSWY3DPEHPK3PXP', key);
    expect(a).not.toBe(b);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptMfaSecret(a, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('refuse de déchiffrer avec une autre clé ou un texte modifié', () => {
    const stored = encryptMfaSecret('JBSWY3DPEHPK3PXP', key);
    const otherKey = deriveMfaEncryptionKey(undefined, 'autre-jwt');
    expect(() => decryptMfaSecret(stored, otherKey)).toThrow();
    const parts = stored.split(':');
    parts[3] = Buffer.from('falsifié').toString('base64');
    expect(() => decryptMfaSecret(parts.join(':'), key)).toThrow();
  });

  it('dérive la clé de JWT_SECRET quand MFA_ENCRYPTION_KEY est absente', () => {
    expect(deriveMfaEncryptionKey(undefined, 'jwt')).toEqual(
      deriveMfaEncryptionKey('', 'jwt'),
    );
    expect(deriveMfaEncryptionKey('k', 'jwt')).not.toEqual(
      deriveMfaEncryptionKey(undefined, 'jwt'),
    );
  });
});
