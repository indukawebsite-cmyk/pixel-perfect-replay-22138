CREATE FUNCTION public.admin_customer_identities()
RETURNS TABLE(user_id uuid, email text, verified_phone text, registered_at timestamptz, active boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT u.id, u.email::text, CASE WHEN u.phone_confirmed_at IS NOT NULL THEN u.phone::text ELSE NULL END, u.created_at, (u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())) FROM auth.users u JOIN public.customers c ON c.user_id=u.id;
END $$;
REVOKE ALL ON FUNCTION public.admin_customer_identities() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_customer_identities() TO authenticated;

CREATE FUNCTION public.admin_sales_report(p_customer_id uuid DEFAULT NULL, p_date_from date DEFAULT NULL, p_date_to date DEFAULT NULL, p_status text DEFAULT NULL, p_method text DEFAULT NULL, p_page integer DEFAULT 0, p_customer_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF p_page < 0 OR p_customer_page < 0 OR p_page > 100000 OR p_customer_page > 100000 OR (p_date_from IS NOT NULL AND p_date_to IS NOT NULL AND p_date_from > p_date_to) OR (p_status IS NOT NULL AND p_status NOT IN ('pending','confirmed','processing','shipped','delivered','cancelled','refunded')) OR (p_method IS NOT NULL AND p_method NOT IN ('razorpay','cod','unknown')) THEN RAISE EXCEPTION 'Invalid filters'; END IF;
 WITH identities AS MATERIALIZED (SELECT * FROM public.admin_customer_identities()),
 people AS MATERIALIZED (SELECT c.id,c.user_id,c.full_name,i.email,i.verified_phone,i.registered_at,i.active FROM public.customers c JOIN identities i ON i.user_id=c.user_id),
 all_sales AS MATERIALIZED (
  SELECT o.id,o.customer_id,o.order_number,o.created_at,o.total,o.status::text AS status,
   CASE WHEN o.coupon_payment_method IN ('cod','razorpay') THEN o.coupon_payment_method WHEN EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.razorpay_order_id IS NOT NULL) THEN 'razorpay' WHEN o.stock_deducted THEN 'cod' ELSE 'unknown' END AS method,
   EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=o.id AND p.status='captured') AS captured,
   EXISTS(SELECT 1 FROM public.refunds r WHERE r.order_id=o.id AND r.status='processed') AS refund_processed
  FROM public.orders o
 ),
 sales AS MATERIALIZED (SELECT s.* FROM all_sales s WHERE (p_customer_id IS NULL OR s.customer_id=p_customer_id) AND (p_date_from IS NULL OR s.created_at >= (p_date_from::timestamp AT TIME ZONE 'Asia/Kolkata')) AND (p_date_to IS NULL OR s.created_at < ((p_date_to+1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AND (p_status IS NULL OR s.status=p_status) AND (p_method IS NULL OR s.method=p_method)),
 order_page AS (SELECT * FROM sales ORDER BY created_at DESC,id LIMIT 25 OFFSET p_page*25),
 customer_page AS (SELECT * FROM people ORDER BY registered_at DESC,id LIMIT 25 OFFSET p_customer_page*25)
 SELECT jsonb_build_object(
  'stats',jsonb_build_object(
   'customers',(SELECT count(*) FROM people),
   'activeCustomers',(SELECT count(*) FROM people WHERE active),
   'newRegistrations',(SELECT count(*) FROM people WHERE (p_date_from IS NULL OR registered_at >= (p_date_from::timestamp AT TIME ZONE 'Asia/Kolkata')) AND (p_date_to IS NULL OR registered_at < ((p_date_to+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))),
   'orders',(SELECT count(*) FROM sales),
   'successfulSales',(SELECT count(*) FROM sales WHERE status NOT IN ('cancelled','refunded') AND NOT refund_processed AND (captured OR (method='cod' AND status='delivered'))),
   'salesValue',(SELECT coalesce(sum(total),0) FROM sales WHERE status NOT IN ('cancelled','refunded') AND NOT refund_processed AND (captured OR (method='cod' AND status='delivered'))),
   'razorpayPayments',(SELECT count(*) FROM sales WHERE method='razorpay' AND captured),
   'codOrders',(SELECT count(*) FROM sales WHERE method='cod'),
   'pendingOrders',(SELECT count(*) FROM sales WHERE status='pending'),
   'cancelledOrders',(SELECT count(*) FROM sales WHERE status='cancelled'),
   'refundedOrders',(SELECT count(*) FROM sales WHERE status='refunded' OR refund_processed)
  ),
  'customers',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.registered_at DESC,c.id) FROM customer_page c),'[]'::jsonb),
  'customer', (SELECT to_jsonb(c) || jsonb_build_object('totalOrders',(SELECT count(*) FROM all_sales s WHERE s.customer_id=c.id),'purchaseValue',(SELECT coalesce(sum(total),0) FROM all_sales s WHERE s.customer_id=c.id AND s.status NOT IN ('cancelled','refunded') AND NOT s.refund_processed AND (s.captured OR (s.method='cod' AND s.status='delivered')))) FROM people c WHERE c.id=p_customer_id),
  'orders',coalesce((SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object(
   'customerName',(SELECT full_name FROM people c WHERE c.id=s.customer_id),
   'items',coalesce((SELECT jsonb_agg(jsonb_build_object('name',i.product_name,'quantity',i.quantity,'variantId',i.variant_id,'variant',concat_ws(' / ',v.size,v.colour))) FROM public.order_items i LEFT JOIN public.product_variants v ON v.id=i.variant_id WHERE i.order_id=s.id),'[]'::jsonb),
   'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('status',p.status,'amount',p.amount) ORDER BY p.created_at) FROM public.payments p WHERE p.order_id=s.id),'[]'::jsonb),
   'refunds',coalesce((SELECT jsonb_agg(jsonb_build_object('status',r.status,'kind',r.kind,'amount',r.amount)) FROM public.refunds r WHERE r.order_id=s.id),'[]'::jsonb),
   'cancellations',coalesce((SELECT jsonb_agg(jsonb_build_object('status',r.status)) FROM public.cancellation_requests r WHERE r.order_id=s.id),'[]'::jsonb),
   'returns',coalesce((SELECT jsonb_agg(jsonb_build_object('status',r.status)) FROM public.return_requests r WHERE r.order_id=s.id),'[]'::jsonb)
  ) ORDER BY s.created_at DESC,s.id) FROM order_page s),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_sales_report(uuid,date,date,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sales_report(uuid,date,date,text,text,integer,integer) TO authenticated;