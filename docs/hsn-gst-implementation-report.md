# HOUSE OF INDUKA — HSN and GST implementation report

**Date:** 28 November 2026

## Result

The HSN classification, server-side GST-inclusive calculations and immutable new-order tax snapshots are implemented. **The complete Shiprocket tax-invoice requirement is not yet complete:** provider tax payloads and invoice generation remain disabled because invoice numbering and actual provider invoice output have not been verified.

No website was published or deployed. No order, payment, refund or shipment was created. Razorpay Live credentials, product prices, stock, images and historical commerce records were not changed.

## Owner-confirmed configuration

- Applicable jewellery HSN: **711311**; GST **3% included in selling prices**.
- Seller: **INDUKA JEWELS PRIVATE LIMITED**, GSTIN **09AAJCI0195C1ZN** (owner-corrected legal name on 28 November 2026; customer-facing brand remains INDUKA).
- Registered invoice address: **5/71 Rastogi Street, Farrukhabad, Uttar Pradesh 209625, India**.
- Seller GST state code: **09**. GSTIN format, checksum and state prefix pass validation; government registration status was not independently checked.
- Customer shipping forms part of the jewellery sale and is **inclusive of 3% GST**, confirmed by the owner following CA review.

## PASS / FAIL / NOT VERIFIED

| Check | Status | Evidence / limits |
| --- | --- | --- |
| All 20 existing jewellery products have HSN/rate | PASS | Individually read back from the database: every SKU has `711311`, rate `3`, classification `silver_jewellery`. Existing SKU strings, including `BR0010`–`BR0020`, were preserved. |
| Future applicable jewellery defaults | PASS | Database insert trigger conditionally supplies HSN/rate for explicit silver classification or confirmed 925 silver in recognised jewellery categories. Isolated PostgreSQL tests execute the actual migration. |
| Non-applicable HSN preservation | PASS | Unrelated products retain their supplied HSN/rate. Unclassified/non-jewellery products are not silently taxed as silver jewellery. The new tax calculator fails safely for unsupported classifications. |
| Admin HSN/rate validation | PASS for code and database tests; browser NOT VERIFIED | Existing editor has classification/HSN/rate fields. Shared validation plus database enforcement prevents missing/wrong applicable HSN/rate. No admin account was granted or modified for this audit. |
| Validated delivery state | PASS | Allow-listed 36 Indian state/UT GST codes; checkout selector and server revalidation reject unknown names or contradictory supplied code/name. Legacy client submissions with exact recognised state names derive the code server-side. PIN format does not prove the PIN's state. |
| UP ₹1,030 tax example | PASS | ₹1,000 taxable, ₹15 CGST, ₹15 SGST, ₹0 IGST; final price ₹1,030. |
| Interstate ₹1,030 tax example | PASS | ₹1,000 taxable, ₹0 CGST/SGST, ₹30 IGST; final price ₹1,030. |
| FAMILYFIRST and active price discounts | PASS | 20% coupon calculated on current selling subtotal; promotion/reference price stored separately. ₹1,030 minus ₹206 yields ₹824 inclusive, taxable ₹800 and GST ₹24. No product-price edits. |
| Shipping GST without double taxation | PASS | ₹103 shipping contains ₹100 taxable + ₹3 GST; ₹149 contains ₹144.66 taxable + ₹4.34 GST. Existing shipping amount/threshold remain unchanged. |
| Multiple products, quantities and rounding | PASS | Integer-paise calculation, BigInt intermediates, proportional largest-remainder discount allocation; odd local GST paise goes to SGST and the rounding policy is stored. |
| New order/item snapshots | PASS in isolated/mocked tests | Store source SKU/HSN, current/reference price, promotion/coupon allocations, inclusive net, taxable/components, shipping, seller and both address snapshots. They are calculated before any order/payment write. No live order was created to validate readback. |
| Historical records and stock preservation | PASS | Before/after hashes match for protected product fields, all 7 orders, 6 order items, 20 stock rows, 7 payments and 3 shipments. All historical tax snapshots/invoice numbers remain NULL. |
| Snapshot immutability | PASS | Database rejects recorded tax/item changes and attempts to backfill historical snapshots; status-only processing remains permitted and repeat processing preserves the same snapshot. |
| Razorpay checkout amount | PASS in mocked test; live NOT VERIFIED | Amount remains inclusive discounted total in paise. Example ₹927 is sent as 92,700 paise, not increased by GST. No real gateway call. |
| COD order amount | PASS in mocked test; live NOT VERIFIED | New COD order/payment records use the same inclusive quote. No actual COD order was placed. |
| Cancellation/refund calculations | PASS regression tests | Existing refund rule remains product subtotal minus discount, shipping excluded; inclusive GST is neither removed nor added again. No refund request or live refund. |
| Duplicate processing/inventory | PASS existing isolated regressions | Existing coupon/finalisation test executes duplicate capture finalisation with one redemption and one stock deduction. New tax immutability tests allow repeated status changes without recalculation. Full live webhook processing was not exercised. |
| Shiprocket API field inspection | PASS | Official domestic API documents per-item `name`, `sku`, `units`, inclusive `selling_price`, tax-inclusive `discount`, percentage `tax`, and `hsn`. Separate taxable/CGST/SGST/IGST monetary fields or state-code/shipping-tax fields are not documented. |
| Proposed Shiprocket payload mapping | PASS locally; provider NOT VERIFIED | Candidate adapter supplies documented fields and preserves paise via unit grouping. Gross subtotal/total discount follows the existing integration convention; the docs describe subtotal after deductions, so provider interpretation must be tested before enabling this adapter. |
| Actual Shiprocket order response with HSN/taxes | NOT VERIFIED | No provider order creation was permitted for this work. The new tax override remains disabled; normal shipping behaviour is preserved. |
| Final Shiprocket tax invoice | NOT VERIFIED — blocks completion | No actual PDF generated or inspected. HSN, seller GSTIN, separate component taxes, discount/shipping treatment and charged-total match are not certified. |
| Invoice numbering | NOT VERIFIED — blocks completion | Requested approved format/next available number. Unique invoice-number storage exists; no number was invented or assigned. |
| Unverified production invoice behaviour disabled | PASS | A source-controlled false gate cannot be enabled from the browser or environment variables. Invoice helper returns `invoice_verification_pending` without making a request. No unverified PDF URL is exposed. |
| Authenticated snapshot access | PASS code inspection; UI readback NOT VERIFIED | Server function uses existing owner/admin RLS and private/no-store responses. It does not expose unverified provider URLs. No new customer tax-details page was introduced. |
| Desktop/mobile checkout selection | PASS | Temporary authenticated customer, desktop 1280×1800 and mobile 390×844: bag→checkout, UP/interstate selection, zero runtime errors, no final horizontal overflow. Checkout was deliberately not submitted. |
| Full test suite | PASS | **18 files, 149 tests passed**, including 36 new tax/integration/database tests. |
| Latest platform build | PASS | Automatic build log reports `build OK` after the changes. |
| Separately executed production build | NOT VERIFIED | Manual project builds are prohibited in this environment; no workaround or manual `bun run build` was used. |

No known failing automated tests or outstanding compilation errors remain. The first migration attempt encountered a SQL syntax error and rolled back completely; the corrected migration was executed in isolated PostgreSQL before successful application. A temporary fixture type error and mobile minimum-width overflow were corrected and rechecked.

## Shiprocket invoice contract and remaining limitations

Official reference: <https://apidocs.shiprocket.in/>. The current domestic collection documents:

- `POST /v1/external/orders/create/adhoc`: documented item tax/HSN fields, addresses with state names, shipping charge, order discount/subtotal and optional invoice number. `customer_gstin` is the buyer's GSTIN, **not** the seller GSTIN.
- `POST /v1/external/orders/print/invoice`: `{ ids: [shiprocketOrderId] }`; result includes `is_invoice_created`, `invoice_url`, `not_created`. API success alone does not establish PDF correctness.
- Per-unit versus per-line discounts, interaction with order discount/subtotal, fractional rupee acceptance, duplicated SKU/unit grouping and the final invoice arithmetic require provider-account verification. No undocumented CGST/SGST/IGST payload keys have been invented.
- The seller's Shiprocket account invoice settings remain unverified. The supplied business details are recorded for new local snapshots, not pushed to provider account settings.

## Exact files added or changed

### Schema (tool-generated)
- `drizzle/migrations/0012_inclusive_gst_tax_snapshots.sql`
- `drizzle/migrations/meta/0012_snapshot.json`
- `drizzle/migrations/meta/_journal.json`
- `src/integrations/supabase/types.ts`

Existing table permissions/RLS and payment/stock database functions are unchanged. No new table was necessary.

### Tax and server code
- `src/lib/india-gst-states.ts` — recognised state-code allow-list.
- `src/lib/product-tax.ts` — classification and admin tax validation.
- `src/lib/gst.ts` — inclusive GST and discount allocation in paise.
- `src/lib/invoice-seller.server.ts` — owner-supplied seller snapshot and GSTIN validation.
- `src/lib/orders.server.ts` — fetch/store authoritative product tax and new order/item snapshots.
- `src/lib/checkout-schema.ts` — state/code validation while supporting exact legacy state names.
- `src/lib/invoices.functions.ts` — owner/admin protected snapshot read with no-store response.
- `src/lib/shiprocket-tax.ts` — **disabled** candidate field adapter and verification gate.
- `src/lib/shiprocket-invoice.server.ts` — **disabled** invoice-request scaffold.
- `src/lib/shiprocket.server.ts` — gated override only; current outbound shipping payload is unchanged while the gate is false.

### Existing screens
- `src/components/shop/CheckoutForm.tsx` — delivery-state selector and bounded mobile field widths.
- `src/lib/admin/api.ts` — tax fields and validation in existing product access.
- `src/routes/_authenticated/admin.products.$productId.tsx` — classification/HSN/rate editing and applicable defaults.
- `src/routes/_authenticated/admin.orders.$orderId.tsx` — stored tax breakdown and explicit historical/unverified-invoice state.

### Tests
- `src/test/gst.test.ts` — 21 business-rule scenarios.
- `src/test/gst-order.test.ts` — 8 server/payment/provider-gate scenarios.
- `src/test/gst-database.test.ts` — 7 actual-migration scenarios in isolated PostgreSQL.
- `src/test/coupon-order.test.ts` — existing COD/prepaid tests updated with realistic tax-aware lines/state codes.

### Documentation
- `AGENTS.md`
- `roadmap.md`
- `.lovable/plan/house-of-induka-hsn-inclusive-gst-and-tax-invoices-2026-11-28.md` — approved pre-implementation report, archived by the plan workflow.
- `docs/hsn-gst-implementation-report.md` — this report.

No changes to Razorpay/refund/webhook implementation, authentication, actual shipping operations, frontend catalogue prices/images or existing policy pages were made. The temporary test customer was used only for browser inspection; no admin role was added.

## Required next steps — not performed

1. Supply/confirm the invoice-number convention and next unused number against existing accounting invoices.
2. Identify an isolated Shiprocket account or explicitly authorise a controlled non-dispatched provider test; do not assume a Shiprocket sandbox exists.
3. Validate order response, download the actual generated invoice and compare every required line/HSN/address/component amount and final total against the stored order/payment snapshot.
4. If Shiprocket cannot produce the required tax breakdown, request approval for a separate authoritative application invoice; do not silently replace the provider invoice.
5. Confirm any CA requirements for credit notes after refunds as an accounting follow-up, without changing the approved refund amount rule.
6. Enable only verified invoice behaviour, run the remaining safe end-to-end checks, then request separate publishing approval.

**Do not publish this as a certified complete Shiprocket tax-invoice integration yet.**