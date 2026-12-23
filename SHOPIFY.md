# Shopify implementation runbook

This runbook covers Shopify provisioning, integrations, and catalog migration. For routine edits,
use [Content management](docs/content-management.md); for PR review, environment scoping, and
release procedures, use [Deployments](docs/deployments.md). Setup steps below are for initial
provisioning or deliberate repairs, not a checklist to rerun against an operating store.
For registered Virginia collection, tour-service taxability and the prepared-food override,
see [Virginia tax maintenance](docs/virginia-tax-maintenance.md).

## 1. Create the Shopify resources

1. Create the Shopify store and complete legal business, payout, tax, notification, refund, and
   policy settings.
2. Add the Arlington fulfillment location and configure Shopify local delivery for the approved
   Northern Virginia ZIP codes and fees. Do not enable conventional shipping or public pickup
   for the ordinary charcuterie delivery catalog. Physical On tour counterparts use the separate
   approved bus-location/$0 fulfillment rollout below.
3. Create a manual collection with handle `charcuterie`. Record its GraphQL ID. For the
   Signature Boards showcase, add the exact product tag `category:signature-boards` to matching
   products in Charcuterie, published to Headless; see [membership maintenance](docs/content-management.md#signature-boards).
4. Create a custom storefront/publication and a Storefront API token with product, inventory, and
   cart access. Record the publication GraphQL ID.
5. Create a Dev Dashboard Admin API app with the minimum scopes needed for products, inventory,
   locations, publications, metaobject definitions, metaobjects, and webhook subscriptions.
   The application exchanges its Client ID and secret for a cached 24-hour Admin token
   automatically. Custom-board request email does not require draft-order API access.
6. Put the IDs and tokens into `.env` locally and Vercel’s encrypted environment variables for
   **both Preview and Production**. A Production-only variable is unavailable to PR previews.
   Redeploy each affected environment after changing variables. Never commit `.env`. Configure
   GitHub Actions credentials separately; see the catalog parity gate below.

The complete variable contract and a one-line schedule example are in `.env.example`.

## 2. Configure catalog metadata and delivery rules

Serving counts use `custom.serving_count` on products (single size) or variants (multiple sizes),
with Storefront `PUBLIC_READ` access on both definitions. Maintain counts as fields, not in names
or descriptions. For the staged snapshot → populate fields → deploy → clean copy workflow, see
[Serving sizes](docs/content-management.md#serving-sizes). Do not remove serving copy before the
field-aware site is deployed, and do not rerun the catalog importer for this maintenance.

Create a real `DELIVERY_SCHEDULE_JSON` using approved ZIP codes, selectable windows, lead time,
and horizon. Manage closures in `booking_blackouts/default`, not this environment fallback.
Weekday keys use Sunday `0` through Saturday `6`; times use 24-hour `HH:mm`.
Delivery windows have no daily or per-window capacity limit.

```sh
npm run shopify:setup
```

This initial setup creates or updates `delivery_schedule/default` and product metafield definitions.
It overwrites an existing schedule with environment values; do not rerun it with stale defaults.
Staff subsequently edit the schedule metaobject in Shopify Admin. Create the tour schedule and
shared blackout entry as described in the [content guide](docs/content-management.md).

Availability and checkout validate ZIP, schedule, lead time, horizon, and Shopify's shared blackouts
directly. The cart calendar loads available dates automatically without a Check dates button. Customers
choose a date, then a time in the select box; the delivery ZIP is validated when saving. Choosing the time
saves the window immediately without a reservation button. The chosen delivery date/window/timezone is stored as cart metadata and visible physical
board line properties in Shopify checkout and orders. Delivery does not consume inventory or need generated products or a cron job.
The legacy `daily_capacity` metaobject field is ignored and no longer provisioned on new stores.
Maintain customer order-confirmation and staff new-order email templates in Shopify separately;
both must show the saved delivery date, window, and timezone. See the
[notification maintenance guide](docs/shopify-notifications.md), which also covers tour guest
counts and pickup/snack details, staff board preparation fields, and explicit payment labels.

Deploy the reservation-free code to Production **before** retiring old reservation products:

```sh
npm run shopify:retire-delivery                 # Read-only plan, shows configured store/count
npm run shopify:retire-delivery -- --apply      # Verify Production, archive old reservation products
```

Use `--site=https://your-production-host` if the primary host changes. The guard requires eligible
windows with no variant IDs and the shared-blackout marker. If all windows are closed, wait until
an eligible window exists rather than bypassing the guard. Archiving preserves orders, variant
IDs, and inventory history. Saved carts are migrated when choosing a window or checking out;
already-open Shopify checkouts are left untouched. Do not delete old products or reset inventory.

### Physical tour-board fulfillment rollout

The approved correction makes separately sold On tour boards physical at the actual/tentative
Virginia boarding destination, using server-only `SHOPIFY_TOUR_BOARD_LOCATION_ID` and the exact
$0 method **Charcuterie provided on your tour — pickup arranged by phone**. Tour seat/bus service remains
non-shipping/non-taxable, food remains taxable, and the customer's real billing stays separate.
All pickup preferences are tentative and arranged by phone; only board bookings use the
NorthSide Social tentative default when no location preference is supplied. Tour-only and
included-sandwich service bookings must have no default address/delivery-address requirement.

Configure both Vercel environments and deploy compatible Production checkout, cron and webhook
code **before** changing existing counterparts' shipping/location flags; older sync code could
undo the migration. See [deployment steps](docs/deployments.md#physical-on-tour-board-rollout),
[verified pickup base addresses](docs/content-management.md#tour-pickup-addresses-and-phone-coordination)
and [tax verification](docs/virginia-tax-maintenance.md). The isolated native prototype passed
Virginia/DC/Maryland billing. For any existing-counterpart migration, deploy compatible
Production code first, then apply and verify the data changes. Historical prototype and live
rollout observations are recorded separately in the [results](docs/transactional-test-results-2026-11-21.md).

## 3. Normalize and import the Squarespace catalog

Store exports under `migration-private/`; that directory and common export filenames are ignored
by Git. First normalize the Squarespace product CSV:

```sh
npm run shopify:normalize -- migration-private/squarespace-products.csv \
  migration-private/charcuterie.normalized.json
```

Review every normalized product before import. Confirm that only active charcuterie products are
present and correct option names, handles, prices, SKUs, image URLs, inventory, categories,
allergens, serving counts, and legacy URLs. The normalizer cannot infer ambiguous business data.
By default it excludes hidden products, titles marked `(former)`, obvious test products, and
Squarespace gift certificates. Use `--include-former` or `--include-tests` only for an intentional
archive import. Products whose Squarespace stock is `Unlimited` remain inventory-untracked. Recreate gift certificates
as native Shopify gift cards instead of ordinary shippable catalog products.

Run the importer without `--apply` first:

```sh
npm run shopify:import -- migration-private/charcuterie.normalized.json
npm run shopify:import -- migration-private/charcuterie.normalized.json --apply
```

The importer upserts by handle, attaches products to the charcuterie collection, denies oversell,
sets inventory at the configured location, and publishes to the custom storefront. Re-running it
is intentional but resets imported product inventory to the reviewed file, so do not re-run it
after live sales without a fresh reconciliation.

## 4. Forms, webhooks, and gift cards

- Custom-board requests use Vercel BotID Basic, explicitly selected in both browser and API code.
  No Cloudflare widget or keys are needed. Vercel handles the challenge routes automatically.
  Keep Vercel OIDC enabled in the project settings so the server can authenticate BotID checks.
  Redeploy after installing the integration, then verify a browser submission sends the request
  email and a direct POST without a browser challenge is rejected. Check BotID results in the
  project's Firewall traffic view. Verification failures block email sending.
  Local `npm run dev` uses the SDK's development behavior (allows humans without a live check);
  production protection must be tested on a Vercel deployment, including Preview.
  Run `npm run test:forms` for API regression tests with simulated verification and email delivery.
- Add a Vercel Firewall rate-limit rule for `/api/custom-board-request` (five requests per ten
  minutes per IP). The application includes a best-effort instance-local limiter, but serverless
  instances do not share that memory.
- Register the Shopify topics needed for operational visibility—product/inventory changes, paid
  orders, cancellations, and refunds—against `https://DOMAIN/api/shopify/webhooks`. Use the custom
  app client secret as `SHOPIFY_WEBHOOK_SECRET` and verify test deliveries in Vercel logs.
- Custom-board requests use Resend (`RESEND_API_KEY` and `CONTACT_EMAIL_FROM`) to email
  `allaboardva.tours.charcuterie@gmail.com`; the customer is the reply-to address. No Shopify
  draft, invoice, inventory reservation, or order is created by submitting the form. The staff
  email includes the request reference, all submitted details, and an Admin link to the new
  draft-order editor. Opening the link only opens that blank editor; it does not prefill, save,
  or send an invoice. An optional copyable Sidekick prompt includes the request reference and
  JSON details to help staff prepare an unsaved draft. The prompt treats customer fields as data
  and the budget as guidance, and asks staff to confirm availability, final price, delivery
  date/window, fees and taxes before saving or sending. Staff review any Sidekick output and
  intentionally prepare/send the invoice from Shopify Admin; the website never runs the prompt.
  See [custom-board request maintenance](docs/content-management.md#custom-board-requests).
  Do not add draft-order app scopes solely for this email workflow.
- Enable a native Shopify gift-card product, include it in the charcuterie collection, and publish
  it to the Headless storefront. `/gift-certificates` redirects to the first native gift card in
  collection order; no product-type or tag conventions are required. Amounts, copy, and images
  stay in Shopify. Customers can select Send as a gift on the Astro product page to specify a
  recipient email, optional name/message, and a send date up to 90 days ahead. The cart carries
  Shopify’s native recipient properties through checkout. Shopify’s Online Store theme settings
  do not configure this custom form. Verify that New gift card and Gift card receipt notification
  templates support recipients, then verify issuance and the recipient/send-date handoff with
  actual buyer receipts. Waiting for native future delivery is outside the owner-confirmed site
  QA gate. Gift-card-only carts skip delivery scheduling; cart edits and checkout remove
  delivery metadata and any legacy reservation lines when no physical products remain. An already-open
  checkout is preserved and the site saves the replacement cart ID. See the
  [content guide](docs/content-management.md#gift-cards) for maintenance and fallback behavior.
- Export outstanding Squarespace gift-certificate liabilities, verify each balance, issue an
  equivalent Shopify replacement, and retain the confidential crosswalk outside Git. Finance or
  the business owner must approve the reconciliation before Squarespace redemption is disabled.

## 5. Verification and cutover

### GitHub catalog parity gate

The **PR checks** workflow runs **Tests and build** on every PR targeting `main`. Apply
[each relevant label](docs/deployments.md#pr-check-labels) independently. Manual runs and
merge groups run all three checks.

- `catalog test required` runs **Catalog parity** for changes to catalog content or display.
  It tests signature tags and product images and compares the Storefront-visible handles in
  the configured Shopify collection with those rendered on `/charcuterie-menu`.
- `check links` runs **Internal links** for any link change. The crawl uses Storefront data
  to include links on product pages.

Only the catalog comparison and link crawl steps use these repository values from
**Settings → Secrets and variables → Actions**.

- Secret: `SHOPIFY_STOREFRONT_ACCESS_TOKEN`
- Variables: `PUBLIC_SHOPIFY_STORE_DOMAIN`, `SHOPIFY_API_VERSION`, and
  `SHOPIFY_CHARCUTERIE_COLLECTION_HANDLE`

Run the catalog tests locally with `npm run test:catalog` and `npm run check:catalog`.
Run `npm run check:links` separately against the [running local site](docs/deployments.md#local-pr-review).

When configuring a default branch ruleset under **Settings → Rules → Rulesets**, include
**Tests and build**, **Catalog parity** and **Internal links**. Review both labels before
merging to confirm any skipped checks are intentional. Vercel production deployments track `main`.

### Cutover verification

1. Run `npm run build`, deploy a Vercel preview, and use Shopify test mode.
2. Reconcile product/variant/image/SKU/price/inventory counts against the approved export.
3. Test eligible and rejected ZIP codes, lead-time boundaries, blackout dates, every delivery
   window, repeated orders choosing the same delivery window without a capacity limit, regular
   inventory, discounts, taxes, email, refunds, cancellations, and intentional restocking.
4. Submit a custom request and verify staff email receipt with no automatic Shopify draft/order.
   Open its staff helper link and inspect the optional prompt. Native manual invoice/payment
   testing is outside this site's integration gate. See the [transactional test plan](docs/transactional-test-plan.md).
5. Buy and redeem a new gift card, then test every legacy replacement case.
6. Crawl Squarespace and the preview domain, add redirects for all renamed/retired routes, and
   validate the dynamic sitemap.
7. Verify the site's checkout handoff, inventory, emails and cart recovery; native payment
   methods/processor settlement are outside the owner-confirmed integration scope. Keep
   Squarespace reachable on a legacy hostname for the agreed 30-day rollback and reconciliation window.

### Cart count after checkout

During checkout handoff the cart shows **Validating your cart…**, followed by
**Opening secure checkout…** with checkout disabled until navigation. The **Resume checkout**
button and ready-to-resume help appear only when viewing a saved, unfinished cart.

The cart page records the saved cart ID in the browser's `aava-shopify-checkout-cart-id`
marker immediately before handing off to Shopify. On the first visible return to any site
page, the header consumes that marker and makes one read through `/api/cart`. There is no
polling or cart request on ordinary marketing-page visits. Returning directly to `/cart`
uses that page's existing cart load instead of an additional header request. Browser back-cache
restoration and tab visibility returns are covered; other tabs update their badges through
browser storage events without fetching Shopify.

Only the API's confirmed `CART_NOT_FOUND` response clears the saved cart and badge. An active
cart retains its customer-item count, excluding retired delivery reservation lines. Network,
upstream and malformed-response failures preserve the saved cart/count and consume the single
attempt; opening the cart provides a retry. Resuming checkout sets a fresh marker. Late header
responses must not overwrite a replacement cart created in another tab. This is browser state,
not an order-completion or payment-confirmation signal. `npm run test:cart` covers recovery.
