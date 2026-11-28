import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SHIPROCKET_TAX_VERIFIED } from "@/lib/shiprocket-tax";
import { setResponseHeader } from "@tanstack/react-start/server";

// Owner/admin RLS is the access boundary. Never reveal other customers'
// invoice addresses or unverified provider invoice URLs.
export const getOrderTaxSnapshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { data: order, error } = await context.supabase.from("orders")
      .select("id,order_number,total,tax_snapshot,invoice_number,invoice_status,invoice_verified_at")
      .eq("id", data.orderId).maybeSingle();
    if (error || !order) throw new Error("ORDER_NOT_FOUND");
    return { ...order, providerInvoiceEnabled: SHIPROCKET_TAX_VERIFIED };
  });