import { SELLER_GST_STATE_CODE } from "@/lib/product-tax";

// Owner-supplied business details, not credentials. Used only when recording
// a new order snapshot; never used to rewrite historical invoices.
export const INVOICE_SELLER = {
  legalName: "INDUKA JEWELS PRIVATE LIMITED",
  gstin: "09AAJCI0195C1ZN",
  address: "5/71 Rastogi Street",
  city: "Farrukhabad",
  pin: "209625",
  state: "Uttar Pradesh",
  stateCode: SELLER_GST_STATE_CODE,
  country: "India",
} as const;

export function validGstin(gstin: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let factor = 1;
  let total = 0;
  for (const char of gstin.slice(0, 14)) {
    const value = alphabet.indexOf(char) * factor;
    total += Math.floor(value / 36) + value % 36;
    factor = 3 - factor;
  }
  return alphabet[(36 - total % 36) % 36] === gstin[14];
}

export function sellerSnapshot() {
  if (!validGstin(INVOICE_SELLER.gstin) || INVOICE_SELLER.gstin.slice(0, 2) !== INVOICE_SELLER.stateCode)
    throw new Error("SELLER_GST_CONFIGURATION_INVALID");
  return { ...INVOICE_SELLER };
}