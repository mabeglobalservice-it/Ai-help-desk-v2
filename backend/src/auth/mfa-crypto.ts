import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

// Étape 5 : la clé TOTP d'un compte est chiffrée en base (AES-256-GCM). Une
// copie de la base seule ne suffit donc pas à générer des codes.
//
// MFA_ENCRYPTION_KEY (recommandé, au moins 32 caractères) donne la clé de
// chiffrement. Sans elle, une clé est dérivée de JWT_SECRET : cela marche
// tout de suite (aucune action sur Render), mais changer JWT_SECRET rendrait
// alors les clés illisibles et chaque compte devrait refaire son activation.
const VERSION = 'v1';

export function deriveMfaEncryptionKey(
  mfaEncryptionKey: string | undefined,
  jwtSecret: string | undefined,
): Buffer {
  const material = mfaEncryptionKey?.trim()
    ? `mfa-key:${mfaEncryptionKey.trim()}`
    : `mfa-from-jwt:${jwtSecret ?? ''}`;
  return createHash('sha256').update(material).digest();
}

export function encryptMfaSecret(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptMfaSecret(stored: string, key: Buffer): string {
  const [version, iv, tag, data] = stored.split(':');
  if (version !== VERSION || !iv || !tag || !data) {
    throw new Error('Format de clé MFA inconnu');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function hashRecoveryCode(normalizedCode: string): string {
  return createHash('sha256')
    .update(`recovery:${normalizedCode}`)
    .digest('hex');
}
