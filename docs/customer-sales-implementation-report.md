# Customer registration, regular prices and Customers & Sales

## Results

| Check | Result | Evidence / remaining verification |
|---|---|---|
| Jaguar regular prices | PASS | BR001 ₹5,899; BR002 ₹4,799; BR003 ₹3,999. Compare-at prices cleared; each retains stock 2 and active status. All three detail pages verified on desktop and 375/390/430px. |
| Retired promotion | PASS | No Diwali badge or struck-through original price on the three real product pages; generic sale support remains for unrelated future discounts. |
| Immediate email registration | PASS (configuration and automated tests) | Hosted settings report email enabled, signup enabled and mailer_autoconfirm=true. Signup navigates only when Auth returns a user/session; failure never navigates. A new real email/password signup and existing customer password login were not exercised using customer credentials. |
| Phone login / verified linking | NOT CONFIGURED | Hosted settings report external.phone=false and phone_autoconfirm=false; sms_provider names Twilio, but this does not prove valid provider credentials. Login/link UI and mocked successful/invalid/expired verification paths pass. No SMS sent. |
| No duplicate phone accounts | PASS (implementation/tests) | signInWithOtp always uses shouldCreateUser:false. New customers first register using email, then verify a phone through authenticated updateUser/verifyOtp(type=phone_change). Existing contact-only phone values are never treated as verified Auth identities. |
| Resend / OTP security | PASS (UI tests); hosted limits NOT CONFIGURED/NOT VERIFIED | 60-second UI resend cooldown; Auth generates, expires and verifies codes. The UI cooldown is not a security boundary. Hosted expiry, verification rate limits and SMS rate limits must be configured and verified before launch. No custom OTP storage or generation. |
| Admin customer overview/history | PASS | Temporary test customer granted a temporary admin role could read real stored purchase histories and filter orders by customer, method, status and date on desktop/mobile. No order was created. Test role removed after verification. |
| Customer isolation | PASS | Same temporary customer denied /admin/customers before the temporary role; isolated PostgreSQL tests refuse anonymous and ordinary-customer direct RPC access. Server checks existing admin role; report preserves public-table RLS. |
| FAMILYFIRST | PASS (regression tests) | Existing account reservation/redemption tests unchanged. Restored price ₹5,899 yields ₹1,179.80 coupon discount and ₹4,719.20 eligible cancellation/return subtotal. No coupon redemption or order created for this task. |
| Commerce integrations | PASS (existing regression suite only) | Razorpay/COD, GST, inventory/cancellation/refund policy and coupon regressions pass. Real gateway delivery, payments, refunds and Shiprocket shipments deliberately not triggered; not end-to-end retested. |
| Tests/build | PASS | Full suite: 170 tests across 23 files. Automatic Lovable build validation reports build OK. Manual production builds are prohibited in this environment; no separately executed production build is claimed. |
| Publish/deploy | NOT PERFORMED | No publish, DNS, webhook, payment mode or production-secret changes. Database price updates and Auth configuration apply to the shared live backend immediately; frontend changes await publishing. |

## Exact external SMS setup

Open **More → Users → Auth settings → Phone settings**. Configure a supported SMS provider before enabling phone authentication. For Twilio, provide its Account SID, Auth Token and Messaging Service SID in the secure provider settings, not frontend code, chat or source files. The messaging service must support Indian +91 recipients; complete applicable Indian A2P/DLT sender/template requirements with the provider. Keep phone auto-confirm disabled. Use the supported OTP template placeholder `{{ .Code }}`.

Configure and verify hosted SMS OTP expiration, SMS send frequency/rate limits and verification rate limits. Suggested rollout values: 5-minute OTP lifetime and at least 60 seconds between sends; these are recommendations, not settings changed or verified by this task. A numerical per-code failed-attempt limit is not exposed by the available tools and has not been implemented as insecure browser logic. Verify the hosted provider's actual limits before claiming that requirement complete. SMS delivery/expiry/abuse tests remain blocked until provider setup and an explicitly authorized recipient are available.

Existing email customers must sign in using email/password once and link their own phone with SMS verification. Public phone-only registration is deliberately unavailable: automatically mapping editable profile phone numbers to Auth accounts would risk takeover and duplicate identities. All existing email/password methods and role checks remain in place. Auto-confirm affects new email signups globally; passwords and admin role assignment remain unchanged. A new email address is no longer evidence of mailbox ownership. Never use unverified email alone for granting roles or merging account histories.

## Reporting definitions

- Active customer account: existing Auth account is neither deleted nor currently banned; not a claim of recent activity.
- Successful sale: captured prepaid order or delivered COD order, excluding cancelled/refunded orders and processed refunds.
- Captured Razorpay count includes captured transactions even when their order was later cancelled; successful-sales metrics exclude those orders.
- Historical method: coupon payment-method snapshot, otherwise Razorpay order ID, otherwise finalized COD stock deduction. Orders without evidence display “not established,” never guessed as successful payment.
- Date ranges use IST calendar-day boundaries. New registrations use the chosen date range; without dates, count is lifetime.
- Customer lists and order histories paginate 25 rows at a time; summary totals cover the complete selection, not just visible rows.
- Historical variant IDs are preserved. Variant labels use current size/colour when available, because historical variant-label snapshots do not exist.
- Existing test orders remain visible in historical totals; no records were deleted or relabelled.

## Files

- `src/lib/phone-auth.ts`, `src/components/auth/PhoneOtp.tsx`
- `src/routes/auth.tsx`, `src/routes/signup.tsx`, `src/routes/_authenticated/account.tsx`
- `src/lib/admin/sales.ts`, `src/lib/admin/sales.functions.ts`
- `src/routes/_authenticated/admin.customers.tsx`, `src/routes/_authenticated/admin.tsx`
- `drizzle/migrations/0013_admin_customers_sales_readonly.sql` plus generated migration metadata, database types and route tree
- `src/test/phone-auth.test.ts`, `src/test/phone-otp.test.tsx`, `src/test/registration.test.tsx`, `src/test/admin-sales.test.ts`, `src/test/admin-sales-database.test.ts`
- `AGENTS.md`, `roadmap.md`, this report

No customer passwords, OTP values, private credentials or payment payloads are returned by the admin report.