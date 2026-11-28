# Tax-inclusive pricing display
- [x] Add the shared muted label beneath customer-facing product selling prices without altering calculations.
- [x] Verify homepage/shop/men/women listings, three product pages, search, cart and bag at desktop and 375/390/430px; 149 tests passed and automatic build OK.

# Regular prices, customer sign-in and Customers & Sales
- [x] Correct legal seller name to INDUKA JEWELS PRIVATE LIMITED for new billing snapshots; preserve storefront brand and historical invoices.
- [ ] Verify legal name in generated Shiprocket PDF; blocked because invoice generation remains gated pending approved safe provider verification and invoice numbering.
- [x] Restore only the three approved Jaguar regular prices and remove their promotion pricing; stock remains 2 each.
- [x] Enable immediate email registration while preserving roles and password protections; hosted setting and session/failure tests verified.
- [x] Add supported phone OTP login and authenticated phone linking without duplicate accounts.
- [ ] Enable/verify SMS delivery, hosted OTP expiry/attempt/rate limits and new/existing verified phone login; owner reports TextLocal configured, but hosted settings still report phone sign-in OFF with provider twilio — needs the Phone settings toggle/provider save confirmed. Authorized test recipient: +918377877923.
- [x] Add server-authorized customer overview, purchase histories and filtered sales dashboard; desktop/mobile real-history checks passed as temporary admin, ordinary-customer denial verified, test role removed.
- [x] Run full tests and desktop/mobile checks; document PASS/FAIL/NOT CONFIGURED without publishing or real commerce transactions in docs/customer-sales-implementation-report.md.

# Refinement pass
- [x] Refine product cards, product navigation and session wishlist.
- [x] Refine collection contrast, navigation and functional catalogue search.
- [x] Refine homepage, newsletter feedback and social placeholders.
- [x] Organise footer and add honest customer-care/policy pages.
- [x] Verify desktop, tablet, mobile and interactions; report pending content.

Remaining content: official catalogue/photos/prices, approved policies, contact/social details. Sign-in, purchasing and newsletter delivery intentionally deferred; no services connected.

# Shopping and collections
- [x] Central typed demo catalogue, filter/sort/search and pagination logic.
- [x] Reusable shop/collection explorer with desktop filters and mobile drawer.
- [x] Six collection heroes, breadcrumbs and demo grids.
- [x] Demo cards, detail navigation and visit-scoped cart with quantity controls.
- [x] Verify filters, sorting, wishlist, cart navigation and responsive layouts.

Shopping placeholders: illustrative INR prices and demo merchandising labels; official catalogue, specifications and secondary product photos awaiting supply. Demo bag is visit-only; real checkout and integrations remain disabled.

# Product detail experience
- [x] Reusable gallery, product information, variants, quantity and accordions.
- [x] Existing bag/wishlist integration, related and visit-only recently viewed products.
- [x] Verify routing, gallery/zoom, variants, quantities and mobile layouts.

Product-detail limitations: galleries currently use one sample photo plus its explicitly labelled crop; ring options are demo-only, not real variants. Verified specifications, real variants/photos/prices and approved shipping/return policies await supply. PIN checks validate format only; no checkout, payments or services connected.

# Demo cart and checkout
- [x] Full cart page with shared quantities, variants, removal and summary.
- [x] Demo coupon validation, illustrative shipping and validated customer/address fields.
- [x] Local demo confirmation snapshot without retaining customer information.
- [x] Verify full desktop/mobile flow and existing shopping routes.

Verified: 52 tests pass; desktop/mobile checkout to confirmation, coupon checks, quantities/removal, same-tab bag refresh, empty states and confirmation refresh. No runtime errors or submission requests. Existing homepage, shop, collection and product routes remain working.

Limitations: bag survives refresh in this tab when session storage is available; customer details and demo confirmations are not persisted. DEMO code applies no discount; ₹150 shipping is an illustrative assumption, not approved pricing. Taxes, live shipping, payments and actual orders remain disabled.
# Cancellation, returns and refunds (design phase)
- [x] Revised architecture plan approved and implemented: schema, guarded cancellation/return functions, refunds, webhook events, admin lockdown, account/admin UI, policy page, tests. Email notifications deferred (no sender domain configured).

# SEO corrections
- [x] Add and verify a router-derived public sitemap and robots reference.
- [x] Correct outdated silver-care and shipping notices using approved information only.
- [ ] Complete shipping policy content once approved destinations, estimates and charges are supplied.

# Secure account coupon
- [x] Add atomic coupon reservations/redemptions and server-priced checkout integration.
- [x] Add checkout coupon controls and admin redemption history.
- [x] Run full tests, isolated PostgreSQL redemption checks, and signed-out desktop/mobile login checks without real transactions.
- [ ] Verify authenticated coupon apply/remove and admin history in the preview; blocked until the requesting user signs in (no matching account for session minting).

# HSN, GST and tax invoices
- [x] Inspect live schema, server pricing, Shiprocket API contracts and existing safeguards; prepare pre-implementation report.
- [x] Record owner confirmation that customer shipping is part of the jewellery sale and inclusive of 3% GST.
- [x] Record the supplied seller name, GSTIN and registered invoice address; validate before invoice activation.
- [ ] Confirm invoice numbering and verify Shiprocket invoice output before enabling tax invoices.
- [x] Implement additive classification and immutable tax snapshots, validated state codes, inclusive tax allocation and admin validation after the pre-implementation checkpoint.
- [ ] Verify Shiprocket amounts and generated invoice; blocked on an isolated/explicitly approved safe test environment. Production tax payload and invoice generation remain disabled.
- [x] Run new tax scenarios (149 tests total), authenticated desktop/mobile state-selection checks and automatic build validation; report unverified invoice output without publishing.
