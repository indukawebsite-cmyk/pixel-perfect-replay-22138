import { describe, expect, it } from "vitest";
import { allocateDiscount, calculateOrderTax, inclusiveTax, toPaise } from "@/lib/gst";
import { checkoutAddressSchema } from "@/lib/checkout-schema";
import { validateProductTax } from "@/lib/product-tax";
import { validGstin, sellerSnapshot } from "@/lib/invoice-seller.server";

const line = { productId: "fixture", variantId: null, name: "Silver fixture", sku: "BR001", price: 1030,
  quantity: 1, hsnCode: "711311", gstRate: 3, taxCategory: "silver_jewellery" };
const address = { name: "Fixture Buyer", email: "fixture@example.com", mobile: "9876543210", address: "Fixture street",
  apartment: "", pin: "209625", city: "Farrukhabad", state: "Uttar Pradesh", country: "India" };
const product = { tax_category: "silver_jewellery", hsn_code: "711311", gst_rate: 3, category: "pendants", material: "925 Sterling Silver" };

describe("owner-approved inclusive GST", () => {
  it("UP ₹1,030 contains ₹1,000 taxable, ₹15 CGST and ₹15 SGST", () => {
    expect(inclusiveTax(103000, "09")).toEqual({ inclusivePaise: 103000, taxablePaise: 100000, gstPaise: 3000, cgstPaise: 1500, sgstPaise: 1500, igstPaise: 0 });
  });
  it("interstate ₹1,030 contains ₹1,000 taxable and ₹30 IGST", () => {
    expect(inclusiveTax(103000, "27")).toEqual({ inclusivePaise: 103000, taxablePaise: 100000, gstPaise: 3000, cgstPaise: 0, sgstPaise: 0, igstPaise: 3000 });
  });
  it("FAMILYFIRST 20% extracts GST from ₹824, without adding tax", () => {
    const tax = calculateOrderTax({ lines: [line], subtotal: 1030, discount: 206, shipping: 0, total: 824, deliveryStateCode: "09" });
    expect(tax.lines[0]).toMatchObject({ couponDiscountPaise: 20600, inclusivePaise: 82400, taxablePaise: 80000, cgstPaise: 1200, sgstPaise: 1200 });
    expect(tax.totals.payablePaise).toBe(82400);
  });
  it("shipping ₹103 is inclusive of ₹3 GST, not an extra charge", () => {
    const tax = calculateOrderTax({ lines: [line], subtotal: 1030, discount: 0, shipping: 103, total: 1133, deliveryStateCode: "09" });
    expect(tax.shipping).toMatchObject({ inclusivePaise: 10300, taxablePaise: 10000, gstPaise: 300, cgstPaise: 150, sgstPaise: 150 });
    expect(tax.totals.payablePaise).toBe(113300);
  });
  it("interstate shipping ₹103 contains ₹3 IGST", () => {
    expect(inclusiveTax(10300, "19")).toMatchObject({ taxablePaise: 10000, igstPaise: 300, cgstPaise: 0, sgstPaise: 0 });
  });
  it("existing ₹149 shipping splits deterministically with no paise loss", () => {
    expect(inclusiveTax(14900, "09")).toEqual({ inclusivePaise: 14900, taxablePaise: 14466, gstPaise: 434, cgstPaise: 217, sgstPaise: 217, igstPaise: 0 });
  });
  it("free shipping has zero taxable value and zero GST", () => {
    expect(inclusiveTax(0, "09")).toEqual({ inclusivePaise: 0, taxablePaise: 0, gstPaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
  });
  it("multiple quantities and lines allocate the exact discounted amount", () => {
    const tax = calculateOrderTax({ lines: [{ ...line, quantity: 2 }, { ...line, productId: "fixture2", sku: "BR002", price: 515, quantity: 3 }], subtotal: 3605, discount: 721, shipping: 0, total: 2884, deliveryStateCode: "27" });
    expect(tax.lines.map((l) => l.couponDiscountPaise)).toEqual([41200, 30900]);
    expect(tax.totals).toMatchObject({ taxablePaise: 280000, igstPaise: 8400, payablePaise: 288400 });
  });
  it("promotion plus coupon preserves reference, selling and net values separately", () => {
    const tax = calculateOrderTax({ lines: [{ ...line, price: 515, referencePrice: 1030 }], subtotal: 515, discount: 103, shipping: 0, total: 412, deliveryStateCode: "09" });
    expect(tax.lines[0]).toMatchObject({ unitReferencePaise: 103000, unitSellingPaise: 51500, promotionalDiscountPaise: 51500, couponDiscountPaise: 10300, taxablePaise: 40000, inclusivePaise: 41200 });
  });
  it("largest-remainder discount allocation preserves each paise", () => {
    expect(allocateDiscount([101, 101, 101], 20)).toEqual([7, 7, 6]);
  });
  it("odd GST paise goes to SGST and still sums to the inclusive price", () => {
    expect(inclusiveTax(100, "09")).toEqual({ inclusivePaise: 100, taxablePaise: 97, gstPaise: 3, cgstPaise: 1, sgstPaise: 2, igstPaise: 0 });
  });
  it("rejects extra tax added to the payable price", () => {
    expect(() => calculateOrderTax({ lines: [line], subtotal: 1030, discount: 0, shipping: 0, total: 1060.90, deliveryStateCode: "09" })).toThrow("TAX_TOTAL_MISMATCH");
  });
  it("does not silently assign jewellery GST to unrelated products", () => {
    expect(() => calculateOrderTax({ lines: [{ ...line, taxCategory: "other", hsnCode: "123456" }], subtotal: 1030, discount: 0, shipping: 0, total: 1030, deliveryStateCode: "09" })).toThrow("PRODUCT_TAX_CONFIGURATION_MISSING");
  });
  it("rejects invalid currency precision and negative totals", () => {
    expect(() => toPaise(1.001)).toThrow("INVALID_CURRENCY_PRECISION");
    expect(() => toPaise(-1)).toThrow("INVALID_CURRENCY_PRECISION");
  });
});

describe("validated GST state codes", () => {
  it("resolves an allow-listed Uttar Pradesh address to state 09", () => {
    expect(checkoutAddressSchema.parse(address).stateCode).toBe("09");
  });
  it("rejects contradictory state code/name", () => {
    expect(checkoutAddressSchema.safeParse({ ...address, stateCode: "27" }).success).toBe(false);
  });
  it("rejects arbitrary and substring-matched state names", () => {
    expect(checkoutAddressSchema.safeParse({ ...address, state: "Uttar Pradesh or Maharashtra" }).success).toBe(false);
    expect(() => inclusiveTax(103000, "99")).toThrow("INVALID_DELIVERY_STATE");
  });
});

describe("admin and seller tax validation", () => {
  it("requires HSN 711311 on applicable jewellery", () => {
    expect(() => validateProductTax({ ...product, hsn_code: null })).toThrow("HSN 711311");
  });
  it("requires 3% for applicable jewellery", () => {
    expect(() => validateProductTax({ ...product, gst_rate: 18 })).toThrow("3% inclusive GST");
  });
  it("does not replace another category's HSN", () => {
    const other = { ...product, material: "Paper", category: "stationery", tax_category: "other", hsn_code: "482010", gst_rate: 12 };
    validateProductTax(other);
    expect(other.hsn_code).toBe("482010");
  });
  it("records the exact approved seller name, address and valid state-09 GSTIN", () => {
    expect(sellerSnapshot()).toMatchObject({ legalName: "INDUKA JEWELS PRIVATE LIMITED", gstin: "09AAJCI0195C1ZN", address: "5/71 Rastogi Street", city: "Farrukhabad", pin: "209625", stateCode: "09" });
    expect(validGstin("09AAJCI0195C1ZN")).toBe(true);
    expect(validGstin("09AAJCI0195C1Z0")).toBe(false);
  });
});