export const SILVER_JEWELLERY_HSN = "711311";
export const SILVER_JEWELLERY_GST_RATE = 3;
export const SELLER_GST_STATE_CODE = "09";
export const JEWELLERY_CATEGORIES = ["pendants", "earrings", "rings", "necklaces", "bracelets"];

export type ProductTaxInput = {
  tax_category: string | null;
  hsn_code: string | null;
  gst_rate: number | null;
  category: string;
  material: string | null;
};

export function isApplicableSilverJewellery(product: Pick<ProductTaxInput, "category" | "material" | "tax_category">) {
  return product.tax_category === "silver_jewellery" ||
    (JEWELLERY_CATEGORIES.includes(product.category) && product.material === "925 Sterling Silver");
}

export function validateProductTax(product: ProductTaxInput): void {
  if (isApplicableSilverJewellery(product)) {
    if (product.tax_category !== "silver_jewellery") throw new Error("Select the silver jewellery tax category for confirmed 925 silver jewellery.");
    if (product.hsn_code !== SILVER_JEWELLERY_HSN) throw new Error("Silver jewellery requires HSN 711311.");
    if (Number(product.gst_rate) !== SILVER_JEWELLERY_GST_RATE) throw new Error("Silver jewellery requires 3% inclusive GST.");
  } else if (product.hsn_code && !/^\d{4}(\d{2})?(\d{2})?$/.test(product.hsn_code)) {
    throw new Error("Enter a valid 4, 6 or 8-digit HSN code.");
  }
}