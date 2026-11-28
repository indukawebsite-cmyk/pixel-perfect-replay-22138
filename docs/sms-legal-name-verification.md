# SMS OTP and legal billing-name verification

## Legal identity

The authoritative seller module now records **INDUKA JEWELS PRIVATE LIMITED**. Customer-facing INDUKA branding, GSTIN, registered address and tax/payment calculations are unchanged.

New COD and prepaid orders obtain the seller identity through `sellerSnapshot()` in `src/lib/orders.server.ts` and persist it in `orders.tax_snapshot.seller.legalName`. Tests execute both order-creation paths against a recording fixture client and assert the exact corrected legal name, unchanged addresses, inclusive totals and payment amount. No real order was created.

Historical orders and invoice snapshots are deliberately not rewritten. Shiprocket invoice generation remains disabled by `SHIPROCKET_TAX_VERIFIED=false`; no local PDF renderer exists. Updating the local seller module does not update Shiprocket's own account invoice identity. The name in a generated PDF cannot be certified until the provider invoice identity, numbering and a safely authorized invoice are verified. No PDF was generated, shipment booked or external billing setting changed.

## SMS OTP

Live public Auth settings were read successfully and still report:

- Phone authentication: disabled.
- Phone auto-confirm: disabled.
- Configured provider type: Twilio (not proof that credentials are present or valid).

The available authentication-setting tool does not expose phone enablement or SMS-provider configuration. No unsupported management calls or substitute custom OTP service were used. A normal Twilio app connector is not the hosted Auth SMS configuration and does not enable phone login automatically.

Required owner action: **More → Users → Auth settings → Phone settings**. Configure the supported provider securely there. For Twilio messaging, use its Account SID, Auth Token and Messaging Service SID, authorize Indian +91 delivery, and satisfy applicable sender/template requirements. Enable SMS Pumping Protection and restrict SMS Geo Permissions to required destinations. Configure hosted OTP expiration and SMS/verification rate limits; keep phone auto-confirm disabled. Do not paste private credentials into chat or frontend environment variables.

The existing login uses `signInWithOtp({phone, options:{shouldCreateUser:false}})`; authenticated phone linking uses `updateUser({phone})`, resend uses `resend({type:'phone_change',phone})`, and verification uses `verifyOtp` with `sms` or `phone_change`. New customers create their email account and verify their phone on that same account; phone-only signup is not enabled because duplicate customer identities must be prevented. Existing editable contact numbers are never treated as verified login identities.

Actual SMS delivery and OTP verification remain **NOT CONFIGURED / NOT TESTED**. A provider configuration confirmation and authorized test recipient were requested. No SMS was sent to guessed numbers, no verification code was fabricated, and the feature is not marked complete. Hosted expiry/failed-attempt limits require real-provider testing; frontend cooldowns are not a substitute for hosted abuse protection.

## Test results

- Full suite: **170 tests across 23 files passed**. Seller validation and both COD/prepaid snapshot tests assert the corrected legal name; existing OTP, coupon, tax, cancellation and inventory regressions pass.
- Automatic platform build: **build OK**. No separately executed production build is claimed.
- Actual SMS receipt, live OTP verification, live new-account mobile flow: **NOT TESTED**, blocked on enabled provider and authorized recipient.
- Generated PDF/legal-name inspection: **NOT VERIFIED**, blocked on existing invoice activation/numbering and safe provider verification.
- No existing database records, orders, stock, payment/shipping credentials, external invoice settings, website branding or production deployment were changed.

Files changed: `src/lib/invoice-seller.server.ts`, `src/test/gst.test.ts`, `src/test/gst-order.test.ts`, `docs/hsn-gst-implementation-report.md`, `roadmap.md`, and this report.