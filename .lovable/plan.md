# HOUSE OF INDUKA — HSN, inclusive GST and tax invoices

## Pre-implementation audit

The application, database and provider settings have not been changed. This document is the required inspection report and proposed implementation checkpoint, not confirmation that tax invoicing is ready.

### Current structure and findings

| Check | Result | Evidence |
| --- | --- | --- |
| Existing catalogue inspected | PASS | All 20 products currently identify their material as `925 Sterling Silver` and purity as `925 (92.5% Silver)`. All are active. Current selling and compare-at prices will be preserved exactly. |
| Product HSN/GST storage | FAIL | `public.products` has no `hsn_code`, `gst_rate` or explicit tax classification. |
| Order tax storage | FAIL | `public.orders` stores subtotal, discount, shipping, total and delivery address, but no state code, tax components, tax version or invoice snapshot. |
| Order-item tax storage | FAIL | `public.order_items` stores product references, name, quantity and purchase price; it has no historical SKU, HSN, discount allocation or tax amounts. |
| Server-authoritative prices | PASS | `src/lib/orders.server.ts` reads current DB selling prices and checks stock. `src/lib/coupons.server.ts` applies the coupon on the server, with shipping excluded from discount. |
| Delivery-state tax validation | FAIL | `src/lib/checkout-schema.ts` accepts state as general validated text, not a recognised Indian GST state code. PIN validation checks format only. |
| Existing shipping charge | PASS for code inspection and owner-confirmed tax treatment | `src/lib/shipping-policy.ts` currently charges ₹149 below ₹2,999 and zero at/above the threshold, using the pre-discount subtotal. This rule will not change. The owner confirmed CA approval that customer shipping forms part of the jewellery sale and is inclusive of 3% GST. No shipping tax calculation exists yet. |
| Shiprocket item submission | FAIL for tax requirements | `src/lib/shiprocket.server.ts` sends name, UUID-derived SKU, units and GST-unspecified purchase price, but no HSN, discount allocation or tax rate. It sends the original subtotal and total discount separately. Provider interpretation of those totals requires verification. |
| Shiprocket invoice generation | FAIL | No call to the invoice-generation endpoint, invoice URL storage, downloaded invoice validation or invoice-number management exists. |
| Seller GSTIN/details | NOT VERIFIED | No GSTIN/business invoice settings exist in application code or public tables. The secret-name inventory has no seller GSTIN/detail settings. Shiprocket account-level seller settings were not inspected. A pickup location is not sufficient evidence of correct invoice details. |
| Existing payment/refund safeguards | PASS for inspected code and existing tests | `src/lib/checkout.functions.ts`, `src/lib/refunds.server.ts`, `src/lib/cancellation-policy.ts` and the Razorpay webhook retain server-only pricing/signatures, existing full-product refund computation and duplicate-processing guards. No new provider calls were made. |
| Baseline regression suite | PASS | 15 test files, 113 tests passed. Includes isolated coupon database tests, not production database writes. |
| Latest preview build | PASS | Latest observed build log reports `build OK`. A new production build was not manually run; the environment prohibits manual project builds. |
| New GST calculations, Shiprocket responses and invoice PDFs | NOT VERIFIED | Not implemented or exercised. No real order, payment, refund, shipment or invoice was created. |

## Verified Shiprocket API contract

Source: the current official [Shiprocket API documentation](https://apidocs.shiprocket.in/), including its domestic `orders/create/adhoc` and `orders/print/invoice` collection entries.

- `POST /v1/external/orders/create/adhoc`: item fields include `name`, `sku`, `units`, `selling_price`, `discount`, `tax`, `hsn`. Selling price is documented as per-unit and GST-inclusive; discount is tax-inclusive; `tax` is the percentage, not the monetary tax amount.
- Order-level documented fields include billing/shipping addresses with state names, `shipping_is_billing`, `shipping_charges`, `total_discount`, `sub_total`, `invoice_number`, `company_name` and `customer_gstin`.
- `customer_gstin` must never be misused for INDUKA's seller GSTIN.
- Separate item taxable value, CGST/SGST/IGST amounts, shipping-tax rate and GST state-code fields are **not documented** in this domestic contract. Do not invent request fields and assume they are honoured.
- The docs describe `sub_total` as after deductions, while the existing integration sends subtotal before coupon deduction plus `total_discount`. Exact discount scope/per-unit behaviour, rounding, fractional currency acceptance and invoice-total calculation need an account-level test; no conclusion that the current provider totals are wrong is justified without it.
- Order creation returns order/shipment IDs and status, not proof of tax-invoice content.
- `POST /v1/external/orders/print/invoice` accepts `{ ids: [shiprocketOrderId] }`. Its documented response includes `is_invoice_created`, `invoice_url`, `not_created`; unsuccessful generation can return `is_invoice_created: false`.
- Actual seller settings, separate tax display, HSN display, discounts, shipping treatment and resulting PDF total remain **NOT VERIFIED**. No automatically enabled invoice behaviour until they pass.

## Decisions needed before tax/invoice activation

1. **Shipping treatment — resolved:** the owner confirmed CA approval that customer shipping forms part of the jewellery supply and is inclusive of 3%. Extract 3% from the collected shipping amount. Shiprocket's own courier-service bill is distinct from the customer sale invoice and must not be substituted for this calculation. Actual provider invoice rendering still needs verification.
2. **Seller details:** approved legal entity name, registered invoice address and GSTIN. The supplied state `09` alone is insufficient; validate seller GSTIN/state consistency without fabricating details.
3. **Invoice authority and numbering:** confirm whether Shiprocket is the authoritative customer tax invoice and how its numbering connects to existing accounting invoices. Use a concurrency-safe unique financial-year sequence only after that convention is confirmed. Existing `IND-*` order numbers do not prove an approved invoice sequence.
4. **Billing-address convention:** checkout currently captures one address and Shiprocket treats billing as delivery. Preserve that convention unless the owner requires separate billing or business GSTIN collection; snapshot both explicitly rather than inventing customer details.
5. **Safe provider verification:** access to a genuinely isolated account/environment or an explicitly approved non-dispatched test order is needed to verify invoice output. Shiprocket is not assumed to provide a sandbox. Razorpay Live credentials must remain untouched; automated tests mock payment and shipment APIs.
6. **Invoice limitations:** if Shiprocket cannot reproduce the authoritative component breakdown, show/report the limitation and request approval for an application-generated authoritative invoice rather than silently substituting one.

The shipping question is resolved; the seller-details question remains open in chat. Production invoice activation stays blocked while the other decisions or provider checks remain unresolved.

## Proposed implementation

### Database migrations — additive and scoped

- `products`: nullable HSN and GST rate plus an explicit classification. Backfill **only** the 20 inspected, applicable silver-jewellery records by verified IDs; no prices, stock, images, slugs or unrelated fields change. Conditionally default `711311` and `3` for newly classified applicable silver jewellery, not every product. Preserve explicit classifications/HSNs for unrelated goods.
- Enforce applicable-product HSN/rate requirements at the database boundary as well as in the admin form; a browser-only check is insufficient.
- `order_items`: nullable SKU/HSN/GST-rate snapshots, original selling and reference prices, promotion/coupon discounts separately, inclusive net value, taxable value, CGST/SGST/IGST components and rounding allocation.
- `orders`: nullable delivery-state code, GST type, taxable/tax totals, shipping inclusive/taxable/component amounts, unique invoice number, versioned immutable seller/address/tax snapshot, invoice generation status and verified invoice URL/reference as needed.
- Historical tax/invoice fields remain NULL and labelled historical/unrecorded, never guessed or backfilled from today's products/settings. No historical order updates. No changes to payments, inventory finalisation or restoration logic.
- Reuse existing tables/access rules. Any genuinely necessary new table receives explicit grants, RLS and owner/admin policies in the same migration. Invoice and tax writes remain server-only.

### Inclusive tax and address calculation

- Use a recognised Indian state/union-territory GST-code selector and server validation; derive the canonical state name from the accepted code. Preserve the submitted address snapshot. Reject unknown/contradictory state identifiers. Do not pretend a format-valid PIN proves state correctness.
- Calculate in integer paise using deterministic rounding/allocation. Allocate order-level coupon discount proportionally across eligible lines with a stable remainder method so line discounts sum exactly to the stored order discount.
- Extract taxes **after** discounts: taxable value = inclusive net value / 1.03; GST = inclusive net minus taxable value. State `09` uses CGST/SGST; other supported states use IGST. Define and store an auditable odd-paise split policy.
- Preserve current product price, coupon totals, shipping threshold and final payable amount. Tax is a breakdown within those totals, never an additional charge.
- Calculate shipping at the now-confirmed inclusive 3%, using the same delivery-state split; do not change the amount collected. Store the shipping component breakdown separately.
- Store the snapshot before gateway order creation; reuse it on retries and webhooks without reading mutable product prices or tax settings. Validate item totals + shipping = order total = payment amount.

### Invoice and provider integration

- Submit actual stored SKU, HSN and GST rate through the documented Shiprocket fields. Reconcile item discounts with order totals so they are not deducted twice.
- Do not send unsupported component-tax/state-code fields. Keep the full authoritative detail in the local snapshot for reconciliation/invoice rendering.
- Add authenticated owner/admin invoice access with server-side authorisation and private/no-store responses. Generate with stored Shiprocket IDs, record response status and inspect the actual PDF. Prevent duplicate generation/number assignment with persisted state and concurrency guards.
- Verify seller GSTIN/address, buyer addresses, HSN, quantity, original price, discounts, taxable values, separate CGST/SGST or IGST, shipping and final amount. Leave provider invoice generation disabled until this passes.
- Preserve cancellation/refund amounts (`subtotal - discount`, shipping excluded). GST is already within that refund amount and must never be subtracted or refunded twice. Flag CA confirmation of credit-note requirements as accounting follow-up; do not alter refund or historical invoice logic silently.

## Test and release gates

- UP ₹1,030: taxable ₹1,000; CGST ₹15, SGST ₹15, IGST ₹0; payable ₹1,030.
- Interstate ₹1,030: taxable ₹1,000; CGST/SGST ₹0, IGST ₹30; payable ₹1,030.
- FAMILYFIRST 20% on ₹1,030: net ₹824, taxable ₹800, GST ₹24; payable unchanged by tax extraction.
- Owner-confirmed 3%-inclusive shipping example ₹103: taxable ₹100 and GST ₹3; tax never added again. Verify UP and interstate shipping splits and the existing ₹149 charge with paise rounding.
- Multiple quantities, multiple lines, fractional prices, promotion plus coupon, rounding remainders, free shipping, unknown states and non-applicable product classification.
- Mocked Razorpay/COD amounts match authoritative inclusive totals; cancellation/refund snapshots and inventory restoration guards remain unchanged; repeated webhook delivery does not recalculate taxes or duplicate invoices.
- Test admin/database enforcement and immutable historical snapshots. Run the complete regression suite plus new tests.
- Inspect actual Shiprocket order response and generated invoice only in an approved safe environment; mocked requests cannot establish final PDF correctness.
- Use the platform build validation and report its result accurately. No manual build workaround, deployment, publication, DNS/webhook/credential change or real transaction.

## Current outcome

Inspection and baseline tests complete; shipping at inclusive 3% is confirmed. Implementation is not yet performed. Remaining blockers: seller invoice details, invoice convention, and a safe path to verify Shiprocket output. No product, order, stock, payment, shipping, credential, schema or application-code change has been made.