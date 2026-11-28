import { fromPaise, toPaise, type TaxSnapshot } from "@/lib/gst";

// No provider tax behaviour is enabled before real response/PDF verification.
// This cannot be switched by a browser, query parameter, or environment flag.
export const SHIPROCKET_TAX_VERIFIED = false;

export type ShiprocketTaxItem = {
  name: string; sku: string; units: number; selling_price: number; discount: number; tax: number; hsn: number;
};

// Candidate adapter for a safe provider verification only. The provider's
// interpretation of item discount versus total_discount/sub_total is not
// certified. Unit grouping keeps each currency amount at exact paise precision.
export function proposedShiprocketTaxFields(snapshot: TaxSnapshot) {
  const orderItems: ShiprocketTaxItem[] = [];
  for (const line of snapshot.lines) {
    const discount = line.promotionalDiscountPaise + line.couponDiscountPaise;
    const base = Math.floor(discount / line.quantity);
    const extra = discount % line.quantity;
    for (const [units, perUnitDiscount] of [[extra, base + 1], [line.quantity - extra, base]]) {
      if (!units || perUnitDiscount === undefined) continue;
      orderItems.push({ name: line.name, sku: line.sku, units,
        selling_price: fromPaise(line.unitReferencePaise), discount: fromPaise(perUnitDiscount),
        tax: line.gstRate, hsn: Number(line.hsnCode) });
    }
  }
  const grossPaise = snapshot.lines.reduce((sum, line) => sum + line.originalPaise, 0);
  const discountPaise = snapshot.lines.reduce((sum, line) => sum + line.promotionalDiscountPaise + line.couponDiscountPaise, 0);
  const representedNetPaise = orderItems.reduce((sum, item) => sum + (toPaise(item.selling_price) - toPaise(item.discount)) * item.units, 0);
  if (representedNetPaise + snapshot.shipping.inclusivePaise !== snapshot.totals.payablePaise)
    throw new Error("SHIPROCKET_TAX_TOTAL_MISMATCH");
  return {
    order_items: orderItems,
    // Keep the existing application's gross subtotal/discount convention
    // explicitly marked as a candidate, not a proven Shiprocket contract.
    sub_total: fromPaise(grossPaise), total_discount: fromPaise(discountPaise),
    shipping_charges: fromPaise(snapshot.shipping.inclusivePaise),
  };
}