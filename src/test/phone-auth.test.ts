import { describe, expect, it } from "vitest";
import { otpSchema, phoneLoginOptions, phoneSchema, PHONE_RESEND_SECONDS } from "@/lib/phone-auth";

describe("Account-safe mobile authentication", () => {
  it("normalizes and validates +91 Indian mobile numbers", () => {
    expect(phoneSchema.parse("+91 98765 43210")).toBe("+919876543210");
    expect(phoneSchema.safeParse("9876543210").success).toBe(false);
    expect(phoneSchema.safeParse("+911234567890").success).toBe(false);
  });
  it("never creates a duplicate account on mobile login", () => {
    expect(phoneLoginOptions("+919876543210")).toEqual({ phone: "+919876543210", options: { shouldCreateUser: false } });
  });
  it("uses a sixty-second resend cooldown as a UI safeguard", () => { expect(PHONE_RESEND_SECONDS).toBe(60); });
  it("only submits six-digit codes to hosted authentication", () => {
    expect(otpSchema.safeParse("123456").success).toBe(true);
    expect(otpSchema.safeParse("12345").success).toBe(false);
    expect(otpSchema.safeParse("abcdef").success).toBe(false);
  });
});