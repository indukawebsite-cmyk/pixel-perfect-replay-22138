// An invoice request is not a shipment booking. This helper is deliberately
// unavailable in production until the provider contract/PDF is certified.
import { SHIPROCKET_TAX_VERIFIED } from "@/lib/shiprocket-tax";

export async function requestShiprocketInvoiceForReview(
  shiprocketOrderId: string,
  token: string,
  request: typeof fetch = fetch,
): Promise<{ ok: boolean; reason: string }> {
  if (!SHIPROCKET_TAX_VERIFIED) return { ok: false, reason: "invoice_verification_pending" };
  if (!/^\d+$/.test(shiprocketOrderId)) throw new Error("INVALID_SHIPROCKET_ORDER_ID");
  const response = await request("https://apiv2.shiprocket.in/v1/external/orders/print/invoice", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ ids: [Number(shiprocketOrderId)] }),
  });
  if (!response.ok) throw new Error(`Shiprocket invoice failed (${response.status})`);
  const result = await response.json() as { is_invoice_created?: boolean; invoice_url?: string; not_created?: unknown[] };
  if (!result.is_invoice_created || !result.invoice_url || result.not_created?.length)
    return { ok: false, reason: "invoice_not_created" };
  // Never mark verified on API success alone or expose an unchecked PDF URL.
  return { ok: true, reason: "pdf_review_required" };
}