import bcrypt from 'bcryptjs';

export const MAX_BCRYPT_PASSWORD_BYTES = 72;

// Existing untagged hashes remain readable. The tag lets newly issued hashes
// reject overlong verification inputs without locking out legacy accounts.
const BOUNDED_BCRYPT_PREFIX = 'bcrypt72:';

export function isBcryptPasswordWithinLimit(password: string): boolean {
  return Buffer.byteLength(password, 'utf8') <= MAX_BCRYPT_PASSWORD_BYTES;
}

export async function hashNewPassword(password: string): Promise<string> {
  if (!isBcryptPasswordWithinLimit(password)) {
    throw new RangeError('Password exceeds the bcrypt input limit');
  }
  return BOUNDED_BCRYPT_PREFIX + await bcrypt.hash(password, 10);
}

export async function verifyStoredPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith(BOUNDED_BCRYPT_PREFIX)) {
    if (!isBcryptPasswordWithinLimit(password)) return false;
    return bcrypt.compare(password, storedHash.slice(BOUNDED_BCRYPT_PREFIX.length));
  }
  // Legacy bcrypt hashes may have been created from >72-byte inputs. Keep
  // their original comparison semantics until the credential is reset.
  return bcrypt.compare(password, storedHash);
}
