import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // Recommended for GCM

/**
 * Derives a 32-byte key for AES-256.
 * In production, set ENVVAULT_MASTER_KEY to a long random secret.
 * For local dev, we derive a deterministic fallback key so the app works out of the box.
 */
function getMasterKey(): Buffer {
  const secret =
    process.env.ENVVAULT_MASTER_KEY ??
    "envvault-local-dev-master-key-not-for-production";

  // Always hash to guarantee a 32-byte key regardless of input length.
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * Encrypts plaintext using AES-256-GCM.
 * Serialized format: iv:authTag:encryptedHex
 */
export function encrypt(text: string): string {
  const key = getMasterKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(text, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("hex"),
    authTag.toString("hex"),
    encrypted.toString("hex"),
  ].join(":");
}

/**
 * Decrypts a payload produced by encrypt().
 * Expects format: iv:authTag:encryptedHex
 */
export function decrypt(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format. Expected iv:authTag:encryptedHex");
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  const key = getMasterKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
