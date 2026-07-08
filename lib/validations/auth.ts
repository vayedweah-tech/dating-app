import { z } from "zod";

export const sendOtpSchema = z.object({
  phoneNumber: z
    .string()
    .min(10, "Phone number must be at least 10 digits")
    .max(15, "Phone number too long"),
});

export const verifyOtpSchema = z.object({
  phoneNumber: z.string().min(10).max(15),
  code: z.string().length(6, "OTP must be 6 digits"),
  dob: z.string().optional(),
  gender: z.enum(["MALE", "FEMALE", "NON_BINARY", "OTHER"]).optional(),
  genderPreference: z
    .enum(["MALE", "FEMALE", "NON_BINARY", "OTHER", "EVERYONE"])
    .optional(),
  referralCode: z.string().max(16).optional(),
});

export const emailLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});
