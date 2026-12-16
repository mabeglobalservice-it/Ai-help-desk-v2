import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';

// Étape 5 : codes à usage unique basés sur le temps (TOTP, RFC 6238), les
// mêmes que ceux de Microsoft Authenticator, Google Authenticator, Authy ou
// 1Password. Écrit avec le module crypto de Node, sans dépendance de plus :
// HMAC-SHA1, pas de 30 secondes, 6 chiffres (réglages par défaut de toutes
// ces applications).

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
// Tolérance d'un pas de chaque côté (± 30 s) pour une horloge de téléphone
// un peu en avance ou en retard, comme le recommande la RFC 6238 §5.2.
export const TOTP_WINDOW = 1;
const SECRET_BYTES = 20;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error('Clé base32 invalide');
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

export function currentTotpStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

export function generateTotpCode(
  secretBase32: string,
  step: number,
  digits: number = TOTP_DIGITS,
): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secretBase32))
    .update(counter)
    .digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return (binary % 10 ** digits).toString().padStart(digits, '0');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Retourne le pas accepté (pour refuser qu'un même code resserve), ou null.
// Un pas inférieur ou égal à lastUsedStep est toujours refusé.
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  options: { nowMs?: number; lastUsedStep?: number | null } = {},
): number | null {
  const normalized = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return null;

  const now = currentTotpStep(options.nowMs);
  for (let delta = -TOTP_WINDOW; delta <= TOTP_WINDOW; delta++) {
    const step = now + delta;
    if (
      options.lastUsedStep !== null &&
      options.lastUsedStep !== undefined &&
      step <= options.lastUsedStep
    ) {
      continue;
    }
    if (safeEqual(generateTotpCode(secretBase32, step), normalized)) {
      return step;
    }
  }
  return null;
}

// Lien otpauth:// lu par les applications d'authentification (en ouvrant
// le lien sur le téléphone, ou en tapant la clé à la main).
export function buildOtpauthUri(
  secretBase32: string,
  accountName: string,
  issuer: string,
): string {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// Clé affichée par groupes de 4 pour la recopier sans erreur.
export function formatSecretForDisplay(secretBase32: string): string {
  return secretBase32.match(/.{1,4}/g)?.join(' ') ?? secretBase32;
}

// Codes de secours : 10 codes XXXX-XXXX, alphabet sans caractères ambigus
// (pas de 0/O ni 1/I/L), environ 40 bits chacun.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RECOVERY_CODE_COUNT = 10;

export function generateRecoveryCodes(
  count: number = RECOVERY_CODE_COUNT,
): string[] {
  return Array.from({ length: count }, () => {
    let raw = '';
    for (let i = 0; i < 8; i++) {
      raw += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    }
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
