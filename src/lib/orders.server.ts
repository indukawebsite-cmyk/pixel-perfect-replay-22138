// Server-only order creation and finalisation. All pricing and stock checks
// happen here against the database — browser totals are never trusted.
import { shippingCharge } from "@/lib/shipping-policy";
import type { CheckoutAddress, CheckoutItem } from "@/lib/checkout-schema";
import { calculateOrderTax, fromPaise } from "@/lib/gst";
import { sellerSnapshot } from "@/lib/invoice-seller.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = any;

export class CheckoutError extends Error {}

export type PricedLine = {
  productId: string;
  variantId: string | null;
  name: string;
  sku: string | null;
  price: number;
  quantity: number;
  lineTotal: number;
  referencePrice?: number | null;
  hsnCode?: string | null;
  gstRate?: number | null;
  taxCategory?: string | null;
};

export type Quote = { lines: PricedLine[]; subtotal: number; shipping: number; total: number; discount?: number; couponCode?: string };

export async function priceAndCheckStock(
  admin: AdminClient,
  items: CheckoutItem[],
  allowInactive: boolean,
): Promise<Quote> {
  const slugs = [...new Set(items.map((item) => item.productId))];
  const { data: products, error } = await admin
    .from("products")
    .select("id,slug,name,sku,price,compare_at_price,is_active,hsn_code,gst_rate,tax_category")
    .in("slug", slugs);
  if (error) throw new CheckoutError("Unable to validate your bag right now. Please try again.");
  const productBySlug = new Map(
    (products ?? []).map((p: { id: string; slug: string }) => [p.slug, p]),
  );
  const productIds = (products ?? []).map((p: { id: string }) => p.id);

  const { data: variants } = await admin
    .from("product_variants")
    .select("id,product_id,stock_quantity,sku")
    .in("product_id", productIds);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const variantById = new Map((variants ?? []).map((v: any) => [v.id, v]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const variantsByProduct = new Map<string, any[]>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const v of (variants ?? []) as any[]) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  const lines: PricedLine[] = [];
  for (const item of items) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const product = productBySlug.get(item.productId) as any;
    if (!product) throw new CheckoutError("One of the pieces in your bag is no longer available.");
    if (!product.is_active && !allowInactive)
      throw new CheckoutError(`${product.name} is not available for purchase yet.`);
    const price = Number(product.price);
    if (!Number.isFinite(price) || price <= 0)
      throw new CheckoutError(`${product.name} cannot be purchased right now.`);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let variant: any = item.variantId ? variantById.get(item.variantId) : undefined;
    if (item.variantId && (!variant || variant.product_id !== product.id))
      throw new CheckoutError(`A selected option for ${product.name} is no longer available.`);
    if (!variant) variant = (variantsByProduct.get(product.id) ?? [])[0];
    if (variant && variant.stock_quantity < item.quantity)
      throw new CheckoutError(
        variant.stock_quantity === 0
          ? `${product.name} is out of stock.`
          : `Only ${variant.stock_quantity} of ${product.name} left in stock.`,
      );

    lines.push({
      productId: product.id,
      variantId: variant?.id ?? null,
      name: product.name,
      sku: variant?.sku ?? product.sku ?? null,
      price,
      quantity: item.quantity,
      lineTotal: price * item.quantity,
      referencePrice: product.compare_at_price == null ? null : Number(product.compare_at_price),
      hsnCode: product.hsn_code ?? null,
      gstRate: product.gst_rate == null ? null : Number(product.gst_rate),
      taxCategory: product.tax_category ?? null,
    });
  }

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const shipping = shippingCharge(subtotal);
  return { lines, subtotal, shipping, total: subtotal + shipping };
}

export async function findExistingOrder(admin: AdminClient, customerId: string, idempotencyKey: string) {
  const { data } = await admin
    .from("orders")
    .select("id, order_number, total, status")
    .eq("customer_id", customerId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  return data;
}

export async function createOrder(
  admin: AdminClient,
  opts: {
    customerId: string;
    address: CheckoutAddress;
    quote: Quote;
    idempotencyKey: string;
    paymentMethod?: "cod" | "razorpay";
  },
) {
  const { address, quote } = opts;
  // Compute before writing anything. Inclusive taxes never increase quote.total.
  const tax = calculateOrderTax({ ...quote, discount: quote.discount ?? 0, deliveryStateCode: address.stateCode });
  const taxSnapshot = { ...tax, seller: sellerSnapshot(),
    billingAddress: { ...address }, deliveryAddress: { ...address } };
  const { data: order, error } = await admin
    .from("orders")
    .insert({
      customer_id: opts.customerId,
      shipping_name: address.name,
      shipping_phone: address.mobile,
      address_line1: address.address,
      address_line2: address.apartment || null,
      city: address.city,
      state: address.state,
      pin_code: address.pin,
      country: address.country,
      subtotal: quote.subtotal,
      discount: quote.discount ?? 0,
      coupon_code: quote.couponCode ?? null,
      coupon_payment_method: quote.couponCode ? opts.paymentMethod : null,
      shipping: quote.shipping,
      total: quote.total,
      status: "pending",
      idempotency_key: opts.idempotencyKey,
      delivery_state_code: tax.deliveryStateCode,
      gst_type: tax.gstType,
      taxable_value: fromPaise(tax.totals.taxablePaise),
      cgst_amount: fromPaise(tax.totals.cgstPaise),
      sgst_amount: fromPaise(tax.totals.sgstPaise),
      igst_amount: fromPaise(tax.totals.igstPaise),
      shipping_taxable_value: fromPaise(tax.shipping.taxablePaise),
      shipping_gst: fromPaise(tax.shipping.gstPaise),
      tax_snapshot: taxSnapshot,
      invoice_status: "not_ready",
    })
    .select("id, order_number")
    .single();
  if (error) {
    if (error.code === "23505" && quote.couponCode) throw new CheckoutError("A coupon checkout already exists for your account. Retry your existing checkout.");
    if (error.code === "23505") return null; // idempotency conflict — caller refetches
    throw new CheckoutError("Could not create your order. Please try again.");
  }

  const { error: itemsError } = await admin.from("order_items").insert(
    quote.lines.map((line, index) => {
      const itemTax = tax.lines[index];
      if (!itemTax) throw new CheckoutError("Order tax details are incomplete.");
      return {
      order_id: order.id,
      product_id: line.productId,
      variant_id: line.variantId,
      product_name: line.name,
      quantity: line.quantity,
      purchase_price: line.price,
      sku_snapshot: itemTax.sku,
      hsn_code: itemTax.hsnCode,
      gst_rate: itemTax.gstRate,
      original_price: fromPaise(itemTax.unitReferencePaise),
      promotional_discount: fromPaise(itemTax.promotionalDiscountPaise),
      coupon_discount: fromPaise(itemTax.couponDiscountPaise),
      taxable_value: fromPaise(itemTax.taxablePaise),
      cgst_amount: fromPaise(itemTax.cgstPaise),
      sgst_amount: fromPaise(itemTax.sgstPaise),
      igst_amount: fromPaise(itemTax.igstPaise),
      tax_snapshot: itemTax,
    };
    }),
  );
  if (itemsError) throw new CheckoutError("Could not create your order. Please try again.");

  const { error: paymentError } = await admin
    .from("payments")
    .insert({ order_id: order.id, amount: quote.total, status: "created" });
  if (paymentError) throw new CheckoutError("Could not create your order. Please try again.");

  return order as { id: string; order_number: string };
}

// Confirms the order and deducts stock exactly once (database-guarded).
export async function finalizeOrder(
  admin: AdminClient,
  orderId: string,
  markPaid: boolean,
  razorpayPaymentId?: string,
) {
  const { data, error } = await admin.rpc("finalize_order", {
    p_order_id: orderId,
    p_mark_paid: markPaid,
    p_razorpay_payment_id: razorpayPaymentId ?? null,
  });
  if (error) throw new CheckoutError("The order could not be finalised.");
  return data as { ok: boolean; already_finalized: boolean; stock_shortfalls: string[] };
}
