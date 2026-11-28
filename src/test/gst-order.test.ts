import { describe, expect, it, vi } from "vitest";
import { createOrder, priceAndCheckStock } from "@/lib/orders.server";
import { calculateOrderTax } from "@/lib/gst";
import { refundAmountFor } from "@/lib/cancellation-policy";
import { createRazorpayOrder } from "@/lib/razorpay.server";
import { proposedShiprocketTaxFields, SHIPROCKET_TAX_VERIFIED } from "@/lib/shiprocket-tax";
import { requestShiprocketInvoiceForReview } from "@/lib/shiprocket-invoice.server";

const line = { productId: "fixture", variantId: null, name: "Fixture", sku: "BR001", price: 1030, quantity: 1, lineTotal: 1030,
  hsnCode: "711311", gstRate: 3, taxCategory: "silver_jewellery" };
const address = { name: "Fixture", email: "fixture@example.com", mobile: "9876543210", address: "Fixture street", apartment: "",
  pin: "209625", city: "Farrukhabad", state: "Uttar Pradesh", stateCode: "09" as const, country: "India" as const };

describe("tax-aware server order integration", () => {
  it.each(["cod", "razorpay"] as const)("%s persists inclusive totals, item HSN and a full address snapshot", async (paymentMethod) => {
    const rows: Record<string, unknown> = {};
    const admin = { from: (table: string) => ({ insert: (value: unknown) => {
      rows[table] = value;
      return table === "orders" ? { select: () => ({ single: async () => ({ data: { id: "fixture-order", order_number: "FIXTURE" }, error: null }) }) } : Promise.resolve({ error: null });
    } }) };
    await createOrder(admin, { customerId: "fixture-customer", paymentMethod, idempotencyKey: "fixture-key", address,
      quote: { lines: [line], subtotal: 1030, discount: 206, shipping: 103, total: 927, couponCode: "FAMILYFIRST" } });
    expect(rows["orders"]).toMatchObject({ total: 927, taxable_value: 900, cgst_amount: 13.5, sgst_amount: 13.5, igst_amount: 0,
      shipping_taxable_value: 100, shipping_gst: 3, delivery_state_code: "09", invoice_status: "not_ready",
      tax_snapshot: { billingAddress: address, deliveryAddress: address, seller: { legalName: "INDUKA JEWELS PRIVATE LIMITED", gstin: "09AAJCI0195C1ZN" } } });
    expect(rows["order_items"]).toEqual([expect.objectContaining({ sku_snapshot: "BR001", hsn_code: "711311", gst_rate: 3,
      purchase_price: 1030, coupon_discount: 206, taxable_value: 800, cgst_amount: 12, sgst_amount: 12 })]);
    expect(rows["payments"]).toMatchObject({ amount: 927 });
  });
  it("fetches HSN/rate/reference values from the database, not a browser input", async () => {
    const selects: string[] = [];
    const admin = { from: (table: string) => ({ select: (fields: string) => {
      selects.push(fields);
      return { in: async () => ({ data: table === "products"
        ? [{ id: "fixture", slug: "fixture-product", sku: "BR001", name: "Fixture", price: 1030, compare_at_price: 2060,
          is_active: true, hsn_code: "711311", gst_rate: 3, tax_category: "silver_jewellery" }]
        : [{ id: "fixture-variant", product_id: "fixture", stock_quantity: 2, sku: null }], error: null }) };
    } }) };
    const quote = await priceAndCheckStock(admin, [{ productId: "fixture-product", quantity: 1 }], false);
    expect(selects[0]).toContain("hsn_code,gst_rate,tax_category");
    expect(quote.lines[0]).toMatchObject({ hsnCode: "711311", gstRate: 3, referencePrice: 2060, sku: "BR001" });
    expect(quote.total).toBe(1179);
  });
  it("Razorpay sends the inclusive discounted total, without adding tax", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "fixture-order", amount: 92700, currency: "INR", status: "created" }), { status: 200 }));
    vi.stubGlobal("fetch", request);
    try {
      await createRazorpayOrder({ amountInr: 927, receipt: "FIXTURE", notes: {} });
      const init = request.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 92700, currency: "INR" });
    } finally { vi.unstubAllGlobals(); }
  });
  it("cancellation and return refund the inclusive product net only", () => {
    expect(refundAmountFor({ subtotal: 1030, discount: 206 })).toBe(824);
  });
});

describe("Shiprocket verification boundary", () => {
  it("proposes documented HSN/tax/SKU fields without unsupported component keys", () => {
    const tax = calculateOrderTax({ lines: [line], subtotal: 1030, discount: 206, shipping: 103, total: 927, deliveryStateCode: "09" });
    const payload = proposedShiprocketTaxFields(tax);
    expect(payload.order_items).toEqual([{ name: "Fixture", sku: "BR001", units: 1, selling_price: 1030, discount: 206, tax: 3, hsn: 711311 }]);
    expect(payload.shipping_charges).toBe(103);
  });
  it("unit grouping preserves a coupon rounding remainder across quantities", () => {
    const tax = calculateOrderTax({ lines: [{ ...line, quantity: 3 }], subtotal: 3090, discount: 0.02, shipping: 0, total: 3089.98, deliveryStateCode: "09" });
    expect(proposedShiprocketTaxFields(tax).order_items.map((item) => [item.units, item.discount])).toEqual([[2, 0.01], [1, 0]]);
  });
  it("does not generate or expose an unverified invoice or make a provider request", async () => {
    const request = vi.fn();
    expect(SHIPROCKET_TAX_VERIFIED).toBe(false);
    expect(await requestShiprocketInvoiceForReview("123", "fixture-token", request)).toEqual({ ok: false, reason: "invoice_verification_pending" });
    expect(request).not.toHaveBeenCalled();
  });
});