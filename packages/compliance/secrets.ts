import crypto from "node:crypto";

function key() {
  const raw = process.env.COMPLIANCE_ENCRYPTION_KEY || process.env.TWILIO_ENCRYPTION_KEY;
  if (!raw) throw new Error("COMPLIANCE_ENCRYPTION_KEY is not configured.");
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length !== 32) throw new Error("COMPLIANCE_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return decoded;
}

export function encryptComplianceBytes(value: Buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptComplianceBytes(value: string) {
  const [ivRaw, tagRaw, encryptedRaw] = value.split(".");
  if (!ivRaw || !tagRaw || !encryptedRaw) throw new Error("Invalid encrypted compliance secret.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(ivRaw, "base64"));
  decipher.setAuthTag(Buffer.from(tagRaw, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedRaw, "base64")), decipher.final()]);
}

export function encryptComplianceSecret(value: string) {
  return encryptComplianceBytes(Buffer.from(value, "utf8"));
}

export function decryptComplianceSecret(value: string) {
  return decryptComplianceBytes(value).toString("utf8");
}

/** Domain-separated authentication without exposing the encryption key. */
export function authenticateComplianceBytes(purpose: string, value: Buffer) {
  return crypto.createHmac('sha256', key()).update(purpose+'\0').update(value).digest();
}
