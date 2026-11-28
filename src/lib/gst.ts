import { gstStateByCode } from "@/lib/india-gst-states";
import { SELLER_GST_STATE_CODE, SILVER_JEWELLERY_HSN } from "@/lib/product-tax";

export type TaxAmounts = {
  inclusivePaise: number; taxablePaise: number; gstPaise: number;
  cgstPaise: number; sgstPaise: number; igstPaise: number;
};
export type TaxInputLine = {
  productId: string; variantId: string | null; name: string; sku: string | null;
  price: number; referencePrice?: number | null; quantity: number;
  hsnCode?: string | null; gstRate?: number | null; taxCategory?: string | null;
};
export type TaxLine = TaxAmounts & {
  productId: string; variantId: string | null; name: string; sku: string;
  quantity: number; hsnCode: string; gstRate: number;
  unitSellingPaise: number; unitReferencePaise: number;
  originalPaise: number; promotionalDiscountPaise: number; couponDiscountPaise: number;
};
export type TaxSnapshot = {
  version: 1; currency: "INR"; pricesIncludeGst: true;
  sellerStateCode: "09"; deliveryStateCode: string; gstType: "intrastate" | "interstate";
  rounding: "line-half-up;largest-remainder-discount;odd-gst-paise-to-sgst";
  lines: TaxLine[]; shipping: TaxAmounts & { gstRate: 3 };
  totals: TaxAmounts & { subtotalPaise: number; couponDiscountPaise: number; payablePaise: number };
};

export function toPaise(value: number): number {
  const scaled = Math.round(value * 100);
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(scaled) || Math.abs(value * 100 - scaled) > 0.000001)
    throw new Error("INVALID_CURRENCY_PRECISION");
  return scaled;
}
export const fromPaise = (value: number) => value / 100;

// BigInt intermediates avoid floating-point drift. Returned JSON is numbers.
function roundRatio(numerator: bigint, denominator: bigint): number {
  const result = Number((numerator * 2n + denominator) / (denominator * 2n));
  if (!Number.isSafeInteger(result)) throw new Error("TAX_AMOUNT_TOO_LARGE");
  return result;
}

export function inclusiveTax(inclusivePaise: number, deliveryStateCode: string): TaxAmounts {
  if (!Number.isSafeInteger(inclusivePaise) || inclusivePaise < 0) throw new Error("INVALID_TAX_AMOUNT");
  if (!gstStateByCode(deliveryStateCode)) throw new Error("INVALID_DELIVERY_STATE");
  const taxablePaise = roundRatio(BigInt(inclusivePaise) * 100n, 103n);
  const gstPaise = inclusivePaise - taxablePaise;
  const local = deliveryStateCode === SELLER_GST_STATE_CODE;
  const cgstPaise = local ? Math.floor(gstPaise / 2) : 0;
  return { inclusivePaise, taxablePaise, gstPaise, cgstPaise,
    sgstPaise: local ? gstPaise - cgstPaise : 0, igstPaise: local ? 0 : gstPaise };
}

export function allocateDiscount(weights: number[], discountPaise: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || weights.some((w) => !Number.isSafeInteger(w) || w < 0) ||
      !Number.isSafeInteger(sum) || sum <= 0 || !Number.isSafeInteger(discountPaise) || discountPaise < 0 || discountPaise > sum)
    throw new Error("INVALID_DISCOUNT_ALLOCATION");
  const shares = weights.map((weight, index) => {
    const raw = BigInt(weight) * BigInt(discountPaise);
    return { index, amount: Number(raw / BigInt(sum)), remainder: raw % BigInt(sum) };
  });
  const remaining = discountPaise - shares.reduce((a, b) => a + b.amount, 0);
  const ranked = [...shares].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; i < remaining; i++) {
    const share = ranked[i];
    if (!share) throw new Error("DISCOUNT_ALLOCATION_FAILED");
    share.amount += 1;
  }
  return shares.map((share) => share.amount);
}

export function calculateOrderTax(input: {
  lines: TaxInputLine[]; subtotal: number; discount: number; shipping: number; total: number; deliveryStateCode: string;
}): TaxSnapshot {
  const weights = input.lines.map((line) => {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10) throw new Error("INVALID_TAX_QUANTITY");
    if (line.taxCategory !== "silver_jewellery" || line.hsnCode !== SILVER_JEWELLERY_HSN || line.gstRate !== 3 || !line.sku)
      throw new Error("PRODUCT_TAX_CONFIGURATION_MISSING");
    return toPaise(line.price) * line.quantity;
  });
  const subtotalPaise = toPaise(input.subtotal);
  const couponDiscountPaise = toPaise(input.discount);
  const shippingPaise = toPaise(input.shipping);
  const payablePaise = toPaise(input.total);
  if (weights.reduce((a, b) => a + b, 0) !== subtotalPaise || subtotalPaise - couponDiscountPaise + shippingPaise !== payablePaise)
    throw new Error("TAX_TOTAL_MISMATCH");
  const discounts = allocateDiscount(weights, couponDiscountPaise);
  const lines: TaxLine[] = input.lines.map((line, index) => {
    const gross = weights[index];
    const discount = discounts[index];
    if (gross === undefined || discount === undefined || !line.sku) throw new Error("TAX_LINE_MISSING");
    const unitSellingPaise = toPaise(line.price);
    const unitReferencePaise = Math.max(unitSellingPaise, toPaise(line.referencePrice ?? line.price));
    return { ...inclusiveTax(gross - discount, input.deliveryStateCode),
      productId: line.productId, variantId: line.variantId, name: line.name, sku: line.sku,
      quantity: line.quantity, hsnCode: SILVER_JEWELLERY_HSN, gstRate: 3,
      unitSellingPaise, unitReferencePaise, originalPaise: unitReferencePaise * line.quantity,
      promotionalDiscountPaise: (unitReferencePaise - unitSellingPaise) * line.quantity, couponDiscountPaise: discount };
  });
  const shipping = { ...inclusiveTax(shippingPaise, input.deliveryStateCode), gstRate: 3 as const };
  const all = [...lines, shipping];
  const sum = (field: keyof TaxAmounts) => all.reduce((total, line) => total + line[field], 0);
  return { version: 1, currency: "INR", pricesIncludeGst: true, sellerStateCode: "09",
    deliveryStateCode: input.deliveryStateCode, gstType: input.deliveryStateCode === "09" ? "intrastate" : "interstate",
    rounding: "line-half-up;largest-remainder-discount;odd-gst-paise-to-sgst", lines, shipping,
    totals: { inclusivePaise: payablePaise, taxablePaise: sum("taxablePaise"), gstPaise: sum("gstPaise"),
      cgstPaise: sum("cgstPaise"), sgstPaise: sum("sgstPaise"), igstPaise: sum("igstPaise"),
      subtotalPaise, couponDiscountPaise, payablePaise } };
}