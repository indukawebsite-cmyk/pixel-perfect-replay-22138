ALTER TABLE public.products ADD COLUMN hsn_code text, ADD COLUMN gst_rate numeric(5,2), ADD COLUMN tax_category text;
ALTER TABLE public.orders ADD COLUMN delivery_state_code text, ADD COLUMN gst_type text, ADD COLUMN taxable_value numeric(14,2), ADD COLUMN cgst_amount numeric(14,2), ADD COLUMN sgst_amount numeric(14,2), ADD COLUMN igst_amount numeric(14,2), ADD COLUMN shipping_taxable_value numeric(14,2), ADD COLUMN shipping_gst numeric(14,2), ADD COLUMN tax_snapshot jsonb, ADD COLUMN invoice_number text, ADD COLUMN invoice_status text, ADD COLUMN invoice_url text, ADD COLUMN invoice_verified_at timestamptz;
ALTER TABLE public.order_items ADD COLUMN sku_snapshot text, ADD COLUMN hsn_code text, ADD COLUMN gst_rate numeric(5,2), ADD COLUMN original_price numeric(14,2), ADD COLUMN promotional_discount numeric(14,2), ADD COLUMN coupon_discount numeric(14,2), ADD COLUMN taxable_value numeric(14,2), ADD COLUMN cgst_amount numeric(14,2), ADD COLUMN sgst_amount numeric(14,2), ADD COLUMN igst_amount numeric(14,2), ADD COLUMN tax_snapshot jsonb;
DO $$
DECLARE ids uuid[] := ARRAY['e88237ec-4371-4c1d-8b51-39422ee6b889','2bc16201-1948-4724-9d11-2352ee8d845e','fa177fc0-657f-42ec-a46b-a41f5ca84758','cf2938d1-3378-4f48-9eda-bd113fc61069','e37ddbbf-d32b-42c6-bf40-864b008eb6bb','f7d4ba98-6b45-409d-a7c3-586fe54346bd','7cad729c-c059-4094-96d9-372158573348','e0333f0f-8023-476a-bd20-b72419036577','0e89810b-a828-48df-a588-d30efd97f652','fa6a9d76-b40b-4584-95bd-bbe7de3e148f','53796868-a1f1-4440-8350-9ea18636db00','71dffb35-8133-4295-9d0e-d3e4ef78b16d','51360bd2-41ca-4ebd-92a5-4de0bf648c29','9c4f3f00-d452-4c42-8767-44091949c095','3a625b19-2397-41e5-975e-28d905be17e3','0bd1939f-77eb-41f0-ad12-c9cc7e68ca08','4e02c315-2554-4fc8-9bb4-1ef871a354a0','d5c39f2d-307b-4a60-b530-0384d09ed766','22867170-538c-4aa6-aabe-20a39b85c914','53958d8b-4258-479d-83b1-0207a01bcd94']::uuid[];
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.products WHERE id=ANY(ids) AND material='925 Sterling Silver' AND category IN ('pendants','earrings','rings','necklaces','bracelets');
 IF n <> 20 THEN RAISE EXCEPTION 'Applicable catalogue changed; stop and re-audit'; END IF;
 UPDATE public.products SET hsn_code='711311',gst_rate=3,tax_category='silver_jewellery' WHERE id=ANY(ids);
END; $$;
CREATE FUNCTION public.validate_product_tax() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE applicable boolean;
BEGIN
 applicable := NEW.tax_category='silver_jewellery' OR (NEW.material='925 Sterling Silver' AND NEW.category IN ('pendants','earrings','rings','necklaces','bracelets'));
 IF TG_OP='INSERT' AND applicable THEN
  NEW.tax_category := 'silver_jewellery'; NEW.hsn_code := coalesce(NEW.hsn_code,'711311'); NEW.gst_rate := coalesce(NEW.gst_rate,3);
 END IF;
 IF applicable AND (NEW.hsn_code IS DISTINCT FROM '711311' OR NEW.gst_rate IS DISTINCT FROM 3::numeric) THEN RAISE EXCEPTION 'Silver jewellery requires HSN 711311 and inclusive GST 3%%'; END IF;
 IF NEW.hsn_code IS NOT NULL AND NEW.hsn_code !~ '^[0-9]{4}([0-9]{2})?([0-9]{2})?$' THEN RAISE EXCEPTION 'Invalid HSN code'; END IF;
 IF NEW.gst_rate IS NOT NULL AND (NEW.gst_rate<0 OR NEW.gst_rate>100) THEN RAISE EXCEPTION 'Invalid GST rate'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER validate_product_tax BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.validate_product_tax();
CREATE FUNCTION public.protect_order_tax_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.tax_snapshot IS NOT NULL AND ROW(NEW.tax_snapshot,NEW.delivery_state_code,NEW.gst_type,NEW.taxable_value,NEW.cgst_amount,NEW.sgst_amount,NEW.igst_amount,NEW.shipping_taxable_value,NEW.shipping_gst,NEW.subtotal,NEW.discount,NEW.shipping,NEW.total) IS DISTINCT FROM ROW(OLD.tax_snapshot,OLD.delivery_state_code,OLD.gst_type,OLD.taxable_value,OLD.cgst_amount,OLD.sgst_amount,OLD.igst_amount,OLD.shipping_taxable_value,OLD.shipping_gst,OLD.subtotal,OLD.discount,OLD.shipping,OLD.total) THEN RAISE EXCEPTION 'Recorded order tax snapshot is immutable'; END IF;
 IF TG_OP='UPDATE' AND OLD.tax_snapshot IS NULL AND NEW.tax_snapshot IS NOT NULL THEN RAISE EXCEPTION 'Historical orders cannot acquire recalculated tax snapshots'; END IF;
 IF NEW.tax_snapshot IS NOT NULL THEN
  IF NEW.delivery_state_code IS NULL OR NEW.delivery_state_code NOT IN ('01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','26','27','29','30','31','32','33','34','35','36','37','38') OR NEW.gst_type IS DISTINCT FROM (CASE WHEN NEW.delivery_state_code='09' THEN 'intrastate' ELSE 'interstate' END) THEN RAISE EXCEPTION 'Invalid GST place of supply'; END IF;
  IF (NEW.tax_snapshot->>'version')::integer IS DISTINCT FROM 1 OR (NEW.tax_snapshot->>'deliveryStateCode') IS DISTINCT FROM NEW.delivery_state_code OR (NEW.tax_snapshot->'totals'->>'payablePaise')::numeric IS DISTINCT FROM round(NEW.total*100) THEN RAISE EXCEPTION 'Invalid tax snapshot total'; END IF;
  IF NEW.taxable_value IS NULL OR NEW.cgst_amount IS NULL OR NEW.sgst_amount IS NULL OR NEW.igst_amount IS NULL OR NEW.taxable_value<0 OR NEW.cgst_amount<0 OR NEW.sgst_amount<0 OR NEW.igst_amount<0 OR NEW.taxable_value+NEW.cgst_amount+NEW.sgst_amount+NEW.igst_amount<>NEW.total THEN RAISE EXCEPTION 'Order tax components do not equal inclusive total'; END IF;
  IF (NEW.delivery_state_code='09' AND NEW.igst_amount<>0) OR (NEW.delivery_state_code<>'09' AND (NEW.cgst_amount<>0 OR NEW.sgst_amount<>0)) THEN RAISE EXCEPTION 'Incorrect GST component split'; END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD.invoice_number IS NOT NULL AND NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN RAISE EXCEPTION 'Invoice number is immutable'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER protect_order_tax_snapshot BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.protect_order_tax_snapshot();
CREATE FUNCTION public.protect_item_tax_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.tax_snapshot IS NOT NULL AND ROW(NEW.tax_snapshot,NEW.sku_snapshot,NEW.hsn_code,NEW.gst_rate,NEW.original_price,NEW.promotional_discount,NEW.coupon_discount,NEW.taxable_value,NEW.cgst_amount,NEW.sgst_amount,NEW.igst_amount,NEW.purchase_price,NEW.quantity,NEW.product_name,NEW.product_id,NEW.variant_id,NEW.order_id) IS DISTINCT FROM ROW(OLD.tax_snapshot,OLD.sku_snapshot,OLD.hsn_code,OLD.gst_rate,OLD.original_price,OLD.promotional_discount,OLD.coupon_discount,OLD.taxable_value,OLD.cgst_amount,OLD.sgst_amount,OLD.igst_amount,OLD.purchase_price,OLD.quantity,OLD.product_name,OLD.product_id,OLD.variant_id,OLD.order_id) THEN RAISE EXCEPTION 'Recorded item tax snapshot is immutable'; END IF;
 IF TG_OP='UPDATE' AND OLD.tax_snapshot IS NULL AND NEW.tax_snapshot IS NOT NULL THEN RAISE EXCEPTION 'Historical items cannot acquire recalculated tax snapshots'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER protect_item_tax_snapshot BEFORE UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.protect_item_tax_snapshot();
CREATE UNIQUE INDEX orders_invoice_number_unique ON public.orders(invoice_number) WHERE invoice_number IS NOT NULL;
COMMENT ON COLUMN public.orders.tax_snapshot IS 'Immutable versioned inclusive-GST and address/seller snapshot for new orders only. NULL means historical tax was not recorded; never backfill from current settings.';
COMMENT ON COLUMN public.orders.invoice_status IS 'NULL on legacy orders. not_ready/pending_review/verified for tax-aware orders; provider invoices remain unverified until reconciled.';
COMMENT ON COLUMN public.products.tax_category IS 'silver_jewellery conditionally defaults HSN 711311 and GST 3 for applicable new jewellery; unrelated classifications are never overwritten.';