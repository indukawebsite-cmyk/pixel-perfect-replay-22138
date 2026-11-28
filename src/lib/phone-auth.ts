import { z } from "zod";

export const PHONE_RESEND_SECONDS = 60;
export const phoneSchema = z.string().trim().transform((value) => value.replace(/[\s()-]/g, ""))
  .refine((value) => /^\+91[6-9]\d{9}$/.test(value), "Enter an Indian mobile number with +91 and 10 digits.");
export const otpSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit SMS code.");
// Phone-only signup is intentionally disabled: link a verified phone from the
// existing signed-in account, preserving its user/customer/order identity.
export const phoneLoginOptions = (phone: string) => ({ phone: phoneSchema.parse(phone), options: { shouldCreateUser: false } });