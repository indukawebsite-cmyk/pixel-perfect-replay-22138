import { describe, expect, it } from "vitest";
import { requireAdminResult, salesFiltersSchema } from "@/lib/admin/sales";
import { couponDiscount } from "@/lib/coupon-policy";
import { refundAmountFor } from "@/lib/cancellation-policy";

describe("Customer and sales report authorization and filters", () => {
  it("refuses normal customer access and fails closed on lookup errors", () => {
    expect(() => requireAdminResult(false, null)).toThrow("Forbidden");
    expect(() => requireAdminResult(null, null)).toThrow("Forbidden");
    expect(() => requireAdminResult(true, new Error("Role lookup failed"))).toThrow("Forbidden");
    expect(() => requireAdminResult(true, null)).not.toThrow();
  });
  it("validates customer IDs, date ranges and bounded pages", () => {
    expect(salesFiltersSchema.safeParse({ customerId: "other-customer" }).success).toBe(false);
    expect(salesFiltersSchema.safeParse({ dateFrom: "2026-11-29", dateTo: "2026-11-28" }).success).toBe(false);
    expect(salesFiltersSchema.safeParse({ page: -1 }).success).toBe(false);
    expect(salesFiltersSchema.parse({ method: "cod", status: "cancelled", page: "2" })).toMatchObject({ method: "cod", status: "cancelled", page: 2 });
  });
  it("preserves FAMILYFIRST and discounted refund amounts at restored regular prices", () => {
    expect(couponDiscount(5899, 20)).toBe(1179.80);
    expect(refundAmountFor({ subtotal: 5899, discount: couponDiscount(5899, 20) })).toBe(4719.20);
    expect(couponDiscount(4799, 20)).toBe(959.80);
    expect(couponDiscount(3999, 20)).toBe(799.80);
  });
});