import crypto from "crypto";

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 999999).toString();
}

export function generateAuthToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function getOtpExpiry(minutes = 10): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}
