# Content management

Use this guide to find the authoritative source for an edit. Shopify supplies commerce data and
operational settings; Astro supplies marketing content, presentation, and the booking interface.
Repository changes go through the [PR and deployment workflow](deployments.md).

## Where to edit

| Content | Authoritative source | Deployment needed? |
| --- | --- | --- |
| Announcement messages and display dates | Shopify → Content → Metaobjects → Announcement banner | No; allow about a minute on new page loads |
| Delivery service area, notice, horizon, windows | Shopify → Content → Metaobjects → Delivery schedule, handle `default` | No; read on availability and checkout |
| Tour operating days, notice, horizon, enabled state, prices | Shopify → Content → Metaobjects → Tour schedule, handle `default` | No; reconcile generated date products after edits |
| Business closures for both tours and delivery | Shopify → Content → Metaobjects → Blackout dates → Business blackout dates | No; availability checks use the list directly; catalog reconciliation follows |
| Products, descriptions, product images, variants, prices, inventory | Shopify → Products; charcuterie collection and Headless publication | No; verify storefront visibility |
| Signature Boards section membership and order | Shopify → Products, tag `category:signature-boards`; order follows Charcuterie | No; keep products in Charcuterie and Headless |
| Grazing board event photos and captions | [Grazing board photos](#grazing-board-photos) in `src/assets/grazing-boards/` | Yes |
| Serving counts | Shopify product/variant `custom.serving_count`; see Serving sizes below | No |
| Ingredients, allergens, dietary labels, preparation hours | Shopify product metafields under `custom` | No |
| Order confirmation and staff new-order email templates | Shopify → Settings → Notifications | No; verify actual received emails |
| Custom-board request recipient and staff email content | `src/data/site.ts` and `src/lib/custom-board-request.ts`; Resend sender in server environment | Yes for code; redeploy after environment edits |
| Marketing copy, FAQs, inquiry prompts, page-specific SEO | Matching files in `src/pages/`; shared components in `src/components/` | Yes |
| Company contact details, navigation, social links | `src/data/site.ts` | Yes |
| Footer layout, navigation labels, newsletter copy, trust and legal lines | `src/components/Footer.astro`, `src/components/NewsletterSignup.astro`, and footer styles in `src/styles/global.css` | Yes |
| Build-your-own ingredient options and size limits | `src/data/board-customizations.json` | Yes |
| Tour pickup venue/station names and full base addresses, sandwiches, preferences, terms version | `src/data/tour-options.ts` | Yes |
| Policy and waiver wording | `src/data/policies.json`, rendered by policy pages | Yes |
| Press coverage | `src/data/press.ts` and `src/pages/press.astro` | Yes |
| Brand colors, typography, responsive layout | `src/styles/global.css`, layouts and components | Yes |
| Local images | `public/images/` and their component/page references | Yes |

Product metafields are fields attached to products, distinct from the four metaobject types below.
The Signature Boards showcase uses the same Shopify products as the full menu, including their
links, images, prices and serving counts.

The shared header overlays the image when `PageHero` is the first element in the page's main
content. It becomes solid after scrolling or while the mobile menu is open. Pages without a
leading image hero retain the solid header. Below 860px the cart icon stays to the right of
the menu button, with an item count when the cart has items. Only the navigation links
collapse into the menu. Tapping the dimmed background or pressing Escape closes the menu
and returns focus to the menu button. Charcuterie and Catering are separate top-level links
on desktop and mobile. Charcuterie leads to the boards overview and its menu links.
Catering opens `/grazing-boards` and remains active on the catering quote form.
Maintain the links in `src/data/site.ts` and the header in `Header.astro` and `src/styles/global.css`.
Announcements remain managed in Shopify.

The footer matches the original Squarespace site's light background and Explore, Follow us,
and Stay in the Loop columns. Marcellus owns the brand and signup heading; Montserrat owns
navigation, newsletter copy, and the centered trust/legal lines. Contact details and social
destinations still come from `src/data/site.ts`. The contact icon opens `/contact` in the
current tab. The trust line's **Learn more** link opens
`/about#credentials`; maintain those credentials in `src/pages/about.astro`.

### Footer email signups

The **Stay in the Loop** form sends the visitor's email address to the general business inbox
(`site.email`, currently `info.allaboardva@gmail.com`) through Resend. It does not create Shopify
customers or subscribers, add Resend contacts, or send a confirmation email to the visitor.
Staff manage any future mailing-list additions and email updates themselves.

Maintain the form in `src/components/NewsletterSignup.astro`, validation and staff email content
in `src/lib/newsletter.ts`, and the destination in `src/data/site.ts`. `/api/newsletter` uses the
existing server-only `RESEND_API_KEY` and verified `CONTACT_EMAIL_FROM` in **both Preview and
Production**. The visitor's address is reply-to; submitted sender/recipient fields are ignored.
The form confirms success only after the email provider accepts the notification. Validation,
a honeypot, same-origin checks, request-size limits, throttling, and retry idempotency protect
the endpoint. `npm run test:newsletter` checks delivery, validation, and failure handling.

## Static site images

The homepage, Experiences, Charcuterie, and Experience Guide opt into a high-priority image
preload in `BaseLayout` through `preloadHeroImage`. Each route shares one `heroImage` value
between that preload and its `PageHero` background, so the browser can start the same image
download from the document head and reuse it for the CSS background. Only the visible hero
is preloaded; social metadata images do not trigger a preload. When changing a hero on these
routes, update the shared value. New routes should opt in only for a visible hero background.

Local marketing images are optimized files in `public/images/`. Their originals remain available
in Git history and through `scripts/assets.curl`. Keep transparent artwork transparent, preserve
aspect ratios, and retain enough resolution for the largest use across all routes.

`scripts/optimize-static-images.mjs` produces these delivery sizes from a separate directory of
originals: header logo 400 px wide; homepage icons 260 px on the longest edge; Contact flourish
700 px wide; footer flourish 240 px wide; front/passenger bus photos 1300 px wide; rear bus photo
1200 px wide. Graphic resizing uses lossless WebP encoding to preserve lettering and illustration
edges. The founders artwork retains its 1500 × 1185 resolution and transparency with WebP quality
90; resized bus photographs use quality 85. The large `flourish-right.webp` remains the source
for homepage decoration; the footer uses the separate `flourish-footer.webp`.

Run `node scripts/optimize-static-images.mjs /path/to/original-images` to regenerate these files.
The script rejects `public/images/` as input to avoid repeated lossy recompression. The full
asset-refresh helper, `sh scripts/fetch-assets.sh`, downloads to a temporary directory and applies
the same optimization before deployment; review its changes before committing. Hero images,
the driver-side bus photo used as a hero, the Quick Pick photo, and Shopify catalog images are
outside this static-image resize recipe. Keep image width/height attributes aligned with the
generated dimensions, and review desktop/mobile layouts after replacing an image.

## Grazing board photos

The homepage, Charcuterie page, menu, navigation, footer and FAQ link to the charcuterie
catering page at `/grazing-boards`. It features custom grazing boards as the specialty.
These event photos belong to the website. Shopify still owns catalog photos.

1. Put up to six photos in `src/assets/grazing-boards/` beside `captions.json`. Name them
   `1.webp`, `2.webp`, and so on through `6.webp`. Lowercase `.jpg`, `.jpeg` and `.png` also work.
   Use one file per number. Prepare web-sized copies and keep the originals separately.
2. Use a wide shot of the full spread for number 1. The first available photo also fills the
   page banner, social preview, homepage and Charcuterie feature. Keep the important details
   near the center so they survive cropping. Use the other slots for different events and close-ups.
3. Edit the matching number in `captions.json`. Describe the image in `alt` for screen readers.
   Use `caption` for a short occasion and confirmed guest count, or leave it blank. Only publish
   photos and event details you have permission to share.
4. Review the PR preview on a phone and desktop. Check the banner, both features and the
   enlarged photos, then merge to publish. A change to the files requires a deployment.

Photos appear in number order. Empty slots are skipped, so five photos work without a sixth.
With no numbered files, the gallery shows labeled examples from the charcuterie menu.
Adding the first event photo replaces all of those examples. The selection lives in
`src/data/grazing-boards.ts`, the layout in `GrazingGallery.astro` and `GrazingFeature.astro`,
and the page copy in `src/pages/grazing-boards.astro`.

## Catalog images

Manage product photos and alt text in **Shopify → Products**. Keep a high-quality original for
each photo; do not upload separate mobile/desktop copies. The site requests responsive versions
from Shopify's CDN, which transforms and caches them as needed without adding product media.
Replacing a photo in Shopify supplies a new versioned image URL on subsequent catalog loads.

`src/lib/product-image.ts` owns the responsive widths and layout sizes used by catalog and
Signature Boards cards, product pages, cart lines, and booking board thumbnails:

| Placement | Width candidates (pixels) | Maximum width |
| --- | --- | --- |
| Cart and tour-booking thumbnails | 120, 240, 360 | 360 |
| Catalog and Signature Boards cards | 240, 400, 600, 800 | 800 |
| Main product photo | 480, 800, 1200, 1600 | 1600 |

Candidates are capped at the original width to avoid upscaling. The browser chooses a version
using the displayed width and screen density; height follows the photo's original aspect ratio,
with existing card/thumbnail cropping preserved. Main product photos load eagerly with high
priority; cards retain lazy loading. Keep the `sizes` fallbacks aligned with `global.css` when
changing these layouts. Local missing-photo fallbacks and non-Shopify URLs remain unchanged.
No Astro image-processing service, Shopify catalog writes, or new configuration is required.
Run `npm run test:catalog` when changing image URL generation or width limits.

## Signature Boards

The `/charcuterie#signature` section displays every storefront-visible **Charcuterie** product
with the exact tag **`category:signature-boards`**. Add/remove that tag in Shopify Products to
maintain membership, preserving other tags. Keep products in Charcuterie and published to the
configured Headless storefront. Card order follows the Charcuterie collection order; there is
no separate Signature Boards collection or duplicate product/variant/inventory record.

Current membership was verified from the live legacy `/charcuterie#signature-boards` section on
November 23, 2026: Great American Graze; Bright & Bold; Meadow & Mediterranean; Touch of Gold;
Bright & Lovely Brunch Board; Holy Smoke; Plant-Based Perfection. Brunch gained the category tag
and Dessert Board lost it; Dessert remains in the full menu. Future approved assortment changes
belong in Shopify tags, not a hardcoded website list.

The site loads the paginated Charcuterie catalog and filters its tags without an eight-card limit.
The existing delivery-product projection hides On tour counterparts. An empty or unavailable
catalog, or no matching tagged products, shows an unavailable notice with full-menu/contact links;
it never substitutes arbitrary products or static recipes. `npm run test:catalog` covers exact
tag selection, more than eight matches and empty results. Verify `/charcuterie#signature` and
`/charcuterie-menu` after tag/publication edits.

## Shopify metaobjects

Open Shopify Admin → Content → Metaobjects. Edit the existing entries below rather than creating
replacement schedule handles: application queries depend on `default`.

### Announcement banner — `announcement_banner`

Each entry has a Name for staff identification, rich-text Content, an enabled switch, and optional
start/end dates. Name is not displayed. Format links, bold, and italics within Content.

Dates are inclusive in `America/New_York`; blank dates are unrestricted. Reversed dates hide the
entry. When enabled entries overlap, the latest start date wins, then latest edit, then
alphabetical handle; undated entries have lowest priority. The application caches entries for
60 seconds and evaluates dates on each request. Verify the banner after a new page load and allow
about a minute for edits to appear. Invalid or unavailable configured content hides the banner.
Local development without Admin credentials displays a sample announcement.

`npm run shopify:setup-announcement` provisions or migrates the definition. It is a schema/setup
operation, not the routine way to edit a message. Verify rendering with `npm run test:announcement`.

### Delivery schedule — `delivery_schedule/default`

Edit eligible ZIP codes, lead time in hours, horizon in days (1–180), and weekly windows JSON.
The horizon is a rolling number of calendar days from today, not a fixed ending month.
Weekday keys use Sunday `0` through Saturday `6`; window times use 24-hour `HH:mm`.
Delivery uses Eastern Time. There is no daily or per-window reservation limit, and no delivery
reservation product is added to the cart. The legacy `daily_capacity` field is ignored.

ZIP-based delivery fees are maintained separately in **Settings → Shipping and delivery →
Local delivery → the fulfillment location**, using delivery zones. Keep those ZIP codes aligned
with this schedule. The confirmed service area is 102 Virginia ZIPs in both native delivery
and `delivery_schedule/default.eligible_zips`. The ten DC codes were removed from both while
preserving Virginia 20598; the 120-day horizon and shared blackouts were unchanged. Maintain
both ZIP lists together for future service-area edits. The owner reconfirmed Virginia-only
delivery on November 22, 2026; the temporary restoration of the ten historical DC ZIPs was
reversed in both settings. Saved settings and public eligibility were verified again. Keep unsupported-ZIP guidance inviting
customers to call **714-715-9836** to ask about delivery; a phone discussion does not mark a ZIP
eligible or bypass saving/checkout validation.

The optional ZIP checker below the banner on `/charcuterie-menu` uses the same delivery schedule
as the cart. A ZIP can be in the delivery area even when no dates are open. The checker shows
that separately from an unsupported ZIP or a failed lookup. Maintain the checker in
`src/components/DeliveryZipCheck.astro` and the phone link in `src/data/site.ts`.

The browser tab remembers a complete ZIP or ZIP+4 from the checker to fill an empty delivery
ZIP field in the cart. Only the first five digits are sent for the lookup. Clearing or changing
the entry to an invalid or unsupported ZIP removes the suggestion. A saved delivery ZIP or a
customer edit in the cart takes precedence. The checker never saves a delivery window.
The cart automatically checks a five-digit ZIP, a complete ZIP+4, or a prefilled ZIP when
the delivery form opens. Editing the ZIP clears the previous result. The menu and cart
share the messages in `src/lib/delivery-zip.ts` and the phone link in `DeliveryZipResult.astro`.
Only the menu reminds customers to choose a date and time in the cart.

Conventional Standard/Express shipping is disabled in **Markets → United
States → Shipping**; local delivery remains configured separately. Automatic delivery estimates
are off because a generic fulfillment estimate does not represent the selected delivery window.
Customers choose a delivery date in the cart calendar, styled like the tour calendar, then
a time in the select box. Available dates load automatically, without a Check dates button or
a ZIP code lookup. The ZIP code is still required and validated when saving and at checkout.
Only dates with eligible windows can be selected; closures, insufficient
notice, and dates outside the horizon are disabled. The time list contains only the selected
date’s windows. Customers can enter their ZIP code before or after choosing a time. If they
choose a time first, the cart keeps it selected and asks for the missing ZIP code. The window
saves automatically once the customer has chosen a time and the ZIP is validated.
The calendar and time selector stay open after saving so the page does not collapse and move
the customer's viewport. Customers can choose another date/time directly; reopening the cart
shows the saved summary with a **Change delivery window** button.
When editing saved delivery details, customers can choose **Keep saved window** to restore
the previous ZIP and time. Checkout waits for a saved selection.
Customers can type a quantity or use the down and up arrows on either side of the number.
The cart groups rapid edits into one update. Confirming zero removes the item.
Changing a quantity keeps the open calendar, selected date, time and ZIP in place while
Shopify confirms the updated line price, subtotal and total. A saved summary stays closed
until the customer chooses to change it. Removing the last physical item hides delivery.
At selection and checkout, the site validates the schedule and shared blackout dates, and copies
the date, window, and timezone onto each physical board's line properties for Shopify's order
summary. Existing open checkouts are preserved by creating replacement carts when details change.
Older saved carts have reservation lines removed when selecting delivery or returning to checkout.

Shopify owns the transactional email templates separately from the storefront. In **Settings →
Notifications**, maintain the customer **Order confirmation** and staff **New order** templates
so charcuterie delivery orders show the physical board line properties **Delivery date**,
**Delivery window**, and **Delivery timezone**. Use the saved order values, not today's schedule
or an estimated shipping date. Omit empty delivery fields for gift-card-only and on-tour orders.
Preserve serving counts, ingredient selections, gift-card details, and existing order information
when editing templates. Back up the current template before an edit, then compare checkout,
order, and both received emails using an approved test purchase; a sample preview alone does
not verify that the actual order properties reached the emails.
See [Shopify order notification maintenance](shopify-notifications.md) for tour guest counts,
pickup/snack details, staff board preparation fields, payment labels, and the full verification workflow.

Closures belong in the shared Blackout dates entry. Schedule and blackout edits apply directly;
no delivery catalog reconciliation or scheduled delivery job is required. Removing a closure
immediately restores otherwise eligible windows. `DELIVERY_SCHEDULE_JSON` is a setup/local
fallback, not the routine content source. `npm run shopify:setup` writes its values into the
schedule, including an existing entry; do not rerun it with stale environment defaults.

After deploying reservation-free delivery to Production, archive the old generated products with
`npm run shopify:retire-delivery` (read-only plan), then `npm run shopify:retire-delivery -- --apply`.
The apply command verifies Production no longer uses reservation variants. Archiving preserves
past orders and inventory history; do not delete products or reset their inventory. See
[SHOPIFY.md](../SHOPIFY.md).

### Tour schedule — `tour_schedule/default`

Edit Enabled, Minimum days in advance, Months ahead to create products, Operating days, Public
seat price, and Whole bus price. Prices are in USD. Booking dates use Eastern Time. The horizon
defaults to six calendar months and accepts one to twelve months.

The Experiences page's public/private starting prices and the gift-card price guide read these
prices from Shopify on each page request, using the shop currency. Maintain them here rather
than in page copy. The Experiences page shows an availability message when tours are disabled
or prices cannot be loaded; the gift-card guide omits unavailable tour rows.

The shared ten-seat capacity is defined by `TOUR_CAPACITY` in `src/lib/tour-schedule.ts`; it is not
an editable metaobject field. Changing capacity requires reviewing bundle and fulfillment behavior.

The daily job `/api/cron/materialize-tours` runs at **03:00 UTC**. It maintains date-specific seat
products and whole-bus bundles sharing those seats, and then reconciles on-tour board variants
when the date sync completes. For a manual tour catalog sync:

```sh
npm run shopify:sync-tours -- --dry-run
npm run shopify:sync-tours
```

These commands use the store configured in local `.env`. The second command writes to Shopify.
Repeat a backfill when `pending > 0` (CLI exit code 2). Use the authenticated job for the combined
tour and board reconciliation, or the board sync described in the [README](../README.md#tour-booking).
Verify `/experiences`, `/booking`, affected dates, and prices after reconciliation.

### Tour pickup addresses and phone coordination

`src/data/tour-options.ts` owns the verified full venue/station base addresses, pickup labels
and tentative default. Repository edits require deployment; do not replace these with a tax
location, private warehouse or invented bus curb. The owner confirmed **Reston Town Center**
for the previously ambiguous Reston choice.

| Choice | Verified base address | Primary source |
| --- | --- | --- |
| NorthSide Social, Clarendon | 3211 Wilson Blvd, Arlington, VA 22201 | [Venue](https://www.northsidesocialva.com/location/arlington/) |
| Ballston Metro | 4230 Fairfax Drive, Arlington, VA 22201 | [WMATA](https://www.wmata.com/ridertools/station/ballston-mu/info) |
| Mosaic District, Merrifield | 2905 District Ave, Fairfax, VA 22031 | [Venue](https://mosaicdistrict.com/directions/) |
| Tysons Metro | 1944 Chain Bridge Road, McLean, VA 22102 | [WMATA](https://www.wmata.com/ridertools/station/tysons/info) |
| Reston Town Center Metro | 12023-A Sunset Hills Rd, Reston, VA 20190 | [WMATA](https://www.wmata.com/ridertools/station/reston-town-center/info) |
| Fairfax Corner | 4100 Monument Corner Dr, Fairfax, VA 22030 | [Venue](https://www.fairfaxcorner.com/directions/) |

**Every pickup preference is tentative and final arrangements are made by phone.** These are
base addresses, not a confirmed boarding curb. Keep that meaning clear on booking and native
Shopify checkout rather than presenting a selected address as a settled travel instruction.

The approved physical-board rollout uses a selected/tentative Virginia boarding destination
only when the booking contains a separately sold charcuterie board. For no preference or
Arrange by phone, use the first option, NorthSide Social, as that board booking's tentative
default and reassure the customer that no final pickup choice is needed to book. Private
custom board pickup needs a genuine Virginia destination. Keep billing genuine and separate.
Tour-only bookings, including an included sandwich incidental to the service fee, have optional
pickup preference/phone coordination and **no default NorthSide or delivery address**.

The source records a blank preference as **No preference**, explicit phone choice as **Arrange
by phone**, and normalizes older **Reston Metro** drafts to **Reston Town Center Metro**. Saved
`Pickup arrangements` explains tentative phone coordination for every booking;
`Tentative fulfillment address` is present only for board bookings. These values are rendered
through explicit escaped notification fields, not interpreted as a confirmed itinerary.

The board's dedicated $0 fulfillment method is **Charcuterie provided on your tour — pickup arranged by phone**. Do not introduce home delivery, the ordinary board-delivery calendar or native public
warehouse pickup. The dedicated rate's eligibility uses **product status ACTIVE** and **variant title ENDS_WITH
On tour**. It has no product-type or tag requirement. The reserved **Fulfillment** option must
remain the final product option so generated variant titles end in **On tour**; merchant option
reordering can remove eligibility and must block handoff rather than offer a different rate.
The pre-cleanup 645-variant audit matched 44 live targets plus one QA target, with no ordinary,
tour-service or gift matches. After QA archival/unpublication, the rule covers 22 ACTIVE board
products/44 live targets and no QA target; the ordinary 35-member collection was preserved.

Routine CLI/cron synchronization still enumerates the full collection: the observed plan had
69 targets across 35 members, including 25 inactive targets. The initial migration of 44 active
variants is not evidence that normal synchronization is limited to active products.

The isolated native checkout prototype passed the billing/tax matrix. Migrate existing live
counterparts only in the documented order; see [deployment ordering](deployments.md#physical-on-tour-board-rollout)
and [tax maintenance](virginia-tax-maintenance.md).

### Blackout dates — `booking_blackouts/default`

Open **Blackout dates → Business blackout dates**. Enter one `YYYY-MM-DD` date per line in Dates.
An empty field intentionally means no closures. Both schedules read this one list; do not edit
legacy per-schedule blackout fields or an environment fallback for closures.

Availability and checkout read the shared list directly without an application cache. Missing or
invalid shared configuration blocks availability. The tour job archives blocked generated tour products;
removing a closure lets tour dates reopen after reconciliation without resetting sold inventory.
Delivery windows reopen immediately when otherwise eligible.

Schedule changes and closures do not cancel or refund existing reservations. Staff must handle
affected bookings separately in Shopify and contact customers through the established process.

## Product maintenance

Maintain tax registration, normal product taxability and prepared-food collection overrides in
Shopify. Tour synchronization owns generated seat/bus variants and keeps their service fees
non-taxable; on-tour board synchronization preserves the source board's taxability. See
[Virginia tax maintenance](virginia-tax-maintenance.md) for the owner's confirmed business
facts, current configuration status and checkout checks.

Edit normal catalog products in Shopify. Ensure intended products belong to the configured
charcuterie collection and are published to the configured Headless storefront. Check product
details and the menu after edits. Automated tour seats, bus bundles, and on-tour
board variants are maintained by synchronization code; do not use them as ordinary editable content.

Catalog cards show an exact price when all currently available choices cost the same. Multi-size
boards with different prices show “From” and the lowest available price. Other products with
different prices, such as gift-card denominations, show a price range.

Do not rerun the Squarespace importer to make routine product edits: applying an import resets
imported inventory to the input file. Preserve inventory, bundle relationships, order history,
and migration provenance. Provisioning and reconciliation details live in [SHOPIFY.md](../SHOPIFY.md).

### Serving sizes

Keep serving counts in Shopify **Serving count** (`custom.serving_count`), as a positive whole
number such as `4`, not `Serves 4`. Both definitions use `single_line_text_field` and must have
Storefront access set to `PUBLIC_READ`.

- Single-size boards: set the product metafield. All its fulfillment variants inherit that count.
- Multi-size boards: leave the product field blank and set each variant's metafield. For example,
  both Delivery and On tour variants of Small serve `4`; both Large variants serve `10`.
- Spell out size names such as Small, Medium, Large, and Extra Extra Large where they distinguish choices; remove serving
  counts from titles, size-option names, and descriptions. Do not infer counts from size names:
  existing Medium custom boards have different documented counts.

The site renders counts from these fields on product cards, the selected product option, the cart,
and tour board selectors. Variant counts take precedence over product counts. The gift-card guide
also uses these fields; it does not parse titles or option names. Product pages update the count
when the selected variant changes. On-tour synchronization copies variant serving counts from
delivery variants to their counterparts. Maintain the delivery source and let synchronization
maintain generated counterparts; see the Shopify runbook.

New cart and tour add-on lines receive a server-derived **Serves** line property, per board, so
the count travels with the Shopify checkout/order line. Before handoff, older carts missing the
property are copied with current counts while preserving delivery, gift and ingredient selections;
the original open checkout is left intact. Previously placed orders are not edited. Custom email
notification templates may need separate review to ensure they display line properties.

#### Migrating existing copy

Use `scripts/shopify/migrate-serving-sizes.mjs`, rather than rerunning setup/import scripts.
It derives counts only from explicit existing serving statements and stops for missing or
conflicting data. Review its snapshot and proposed title/description/option changes before writes.

```sh
node --env-file=.env scripts/shopify/migrate-serving-sizes.mjs --phase=plan --snapshot=/absolute/path/serving-sizes.json
node --env-file=.env scripts/shopify/migrate-serving-sizes.mjs --phase=fields --snapshot=/absolute/path/serving-sizes.json
```

The plan step is read-only in Shopify and creates a new local snapshot without overwriting an
existing file. The fields step creates/exposes the definitions and populates counts while keeping
all copy unchanged. Verify the counts through Storefront and review the new site display in a PR.
**Deploy the site support before removing the old copy**; the older production gift-card guide
and tour selector still depend on names. Then run:

```sh
node --env-file=.env scripts/shopify/migrate-serving-sizes.mjs --phase=cleanup --snapshot=/absolute/path/serving-sizes.json --production-url=https://aava-site.vercel.app
```

Use the verified production host. Cleanup checks production product pages for field-aware display,
confirms the populated fields, and preserves product handles, option-value IDs, variant IDs,
prices, inventory settings, and tour source relationships. It changes existing option values in
place with `LEAVE_AS_IS`; it does not recreate variants. Re-running the same snapshot resumes
completed cleanup steps, but unrelated catalog edits stop it for review. Keep the snapshot outside
source control for recovery. Verify catalog cards, product choices, cart, gift guide and tour
board choices after cleanup. `npm run test:cart` and `npm run test:booking` cover this behavior.

## Custom-board requests

The quote buttons on `/grazing-boards` open `/custom-board-request?board=grazing`. The page
invites the customer to request a catering quote. Staff see **Grazing board request** in the
subject and message, and the optional Sidekick data includes the board type. The customer's
occasion and notes stay separate. The regular link still opens the general custom request form.

The public `/custom-board-request` form emails `allaboardva.tours.charcuterie@gmail.com` through
Resend. Its recipient is server-owned business configuration in `src/data/site.ts`; the request
email and invoice helper are maintained in `src/lib/custom-board-request.ts`. Reuse
`RESEND_API_KEY` and the verified `CONTACT_EMAIL_FROM` sender in both Vercel environments where
sending is intended. Keep the customer's address as reply-to, never as the sending identity.

Submitting the form does not create a Shopify draft, invoice, order or inventory reservation.
The staff email contains the reference and all requested name/contact, date/address/ZIP, guest
count, budget, dietary, theme and notes fields. It includes a link to Shopify Admin's new
draft-order editor, without customer data in its URL. That link opens a blank editor and makes
no saved order or email by itself. Authorized staff must review availability, agree the price
and delivery date/window with the customer, enter delivery fees and taxes, and send the invoice
from Shopify. The resulting checkout and order are owned by Shopify.

The email also contains an optional copyable Shopify Sidekick prompt. The plain Admin link does
not prefill a draft: staff may instead paste the prompt into Sidekick to help prepare an unsaved
draft. It includes the reference and submitted details in a JSON data block, explicitly treating
customer text as data rather than instructions. The submitted budget is guidance, not an agreed
price. Staff must confirm availability, final prices, delivery date/window, fees and taxes, review
any generated draft, and intentionally save or send only after that review. Neither receiving
the email nor clicking its link runs Sidekick or creates a saved draft. Staff can always enter the
same details manually. See [Shopify's draft-order guidance](https://help.shopify.com/en/manual/fulfillment/managing-orders/create-orders/create-draft).

BotID Basic, same-origin checks, validation, consent, a spam trap and rate limiting protect the
request route. A provider outage or missing email configuration must show a retry/contact error,
preserve entered details and avoid reporting success. The success message means the request
was sent for review; it must not promise a confirmed booking, availability, price or invoice.
The web form needs no Shopify credentials or draft-order write scope. Run `npm run test:forms`
and verify a real controlled staff email, its reply-to and reference, and its invoice link before
release. Native manual invoice/payment testing is optional operations work, outside the site's
integration gate, and does not prove request email delivery.

## Repository content changes

Edit the source listed above, use existing components and styles, and review changed routes on
desktop and mobile in the PR preview. Run the checks appropriate to the change, including relevant
behavior tests. Keep internal links relative so reviewers stay on the preview host.

Policies are checked-in snapshots with source provenance. Preserve approved wording unless the
task authorizes a policy change. Approved amendments retain source/capture provenance and record
`amendedAt` and `amendmentNote`. Private tours have no minimum guest count (maximum 10); the
tasting-fee policy approved November 22, 2026 requires customers to pay wineries directly
on tour day. Winery payment and refund policies apply; the former All ABoard VA tasting-fee
collection/refund cutoff is superseded. Keep the cancellation policy, FAQ, guide, booking copy
and gift price guide aligned. New bookings record terms version `2026-11-23`; existing order
acknowledgments and history are not rewritten.
Cancellations are made by calling the current business phone in `src/data/site.ts`. Shared
call guidance lives in `src/components/CancellationNotice.astro` (including the shared tour planner); keep the policy snapshot and
FAQ aligned. Booking-help forms and email handle other questions/change requests and do not
cancel reservations or orders. The November 23, 2026 channel amendment leaves deadlines/fees
unchanged; no business hours, voicemail or receipt-time rules are defined here.
Policy pages display the wording; they do not independently collect signed waivers.
The `cleaning-damage` snapshot in `src/data/policies.json` supplies the Experience Guide’s
Cleaning & Damage section; booking links directly to `/experience-guide#cleaning-damage`.

Use `./scripts/fetch-assets.sh` only when refreshing migrated source images, and review resulting
binary changes.

Food storage and serving guidance appears in `src/components/FoodCare.astro` on food product
pages, the FAQ, and the food-waiver snapshot in `src/data/policies.json`. Keep refrigeration,
two-hour consumption (including travel time), and separately packed bread/cracker guidance aligned.
Tour preparation and pre-departure communication copy lives in the Experience Guide and FAQ.
Staff coordinate by phone and email details before departure; these pages do not promise an
automated 72-hour packet or day-before SMS.

### Gift cards

Manage native gift-card products, amounts, descriptions, and images in Shopify → Products.
Include the gift-card product in the configured charcuterie collection and publish it to the
Headless storefront. The site uses Shopify’s native `isGiftCard` flag; no tags or product type
are needed. The Gift Cards navigation and homepage/charcuterie links go to `/gift-certificates`,
which redirects to the first native gift card in the collection’s manual order. If unavailable
or unconfigured, the page offers a gift-certificate inquiry instead.

Shared storefront redemption terms live in `src/components/GiftCardTerms.astro` and the FAQ:
no expiry, code at checkout, partial redemption with the remaining balance usable later,
non-refundable and no cash redemption. Shopify owns the actual expiry settings; the current
no-expiry setting was confirmed during content review. Keep storefront terms aligned with any
approved setting or policy change. Outstanding legacy certificates require staff balance
verification and assistance; the site does not automatically import or reconcile them.

Gift-card amount choices are read directly from the product's Shopify variants and sorted by
price; add or remove denominations in Shopify, with no code change needed. The price guide on
the gift-card product page also reads Shopify on each page request. Charcuterie prices come
from available, published delivery variants grouped by variant `custom.serving_count`, falling
back to the product's `custom.serving_count`. Gift cards, delivery
slots, scheduled tours, and on-tour variants are excluded. The displayed groups are serves 4,
8, 10, and 15. All charcuterie groups show approximate guidance: the midpoint of the current
price range, rounded to the nearest $25 (minimum $25).
Tour prices come from `tour_schedule/default` (`seat_price` and `bus_price`) in the shop currency;
disabled tours are omitted. Missing sources omit their rows rather than displaying fixed fallback
prices, and do not prevent gift-card purchases. See `src/components/GiftCardPriceGuide.astro`
and `src/lib/gift-card-guide.ts`. `npm run test:cart` covers the guide's grouping and calculations.

Customers choose an amount and one of two delivery options on the product page before adding
it to the cart. **Send me the gift card code now** is selected by default and sends to the buyer’s
checkout email after purchase. **Send the gift card code email to another recipient on a specified
day** reveals the recipient form, which collects a required email, optional name (255 characters),
message (200 characters), and send date up to 90 days ahead. Blank send dates mean sending after
purchase. Switching back to the buyer option hides and disables the recipient fields. Shopify sends
scheduled emails approximately 4–10 a.m. in the purchasing customer’s timezone, captured from
the browser; customers cannot select an exact time. Quantity applies to that same recipient.
Add cards separately for different recipients. The cart shows the recipient and date; to change
them, remove the card and add it again. Saved dates that have passed must be updated before checkout.

Recipient fields are implemented in `src/components/GiftCardRecipient.astro` and validated in
`src/lib/gift-card.ts`. The server creates Shopify’s native line properties, including
`__shopify_send_gift_card_to_recipient` and `__shopify_offset`, rather than accepting arbitrary
attributes. Cart copies preserve them. `npm run test:cart` includes recipient validation,
date/timezone boundaries, and cart-copy preservation. Theme recipient settings in Shopify
Online Store do not affect this Astro storefront. Maintain the **New gift card** and **Gift card
receipt** notification templates in Shopify → Settings → Notifications → Customer notifications;
customized templates must support recipient details. See Shopify’s
[recipient form documentation](https://shopify.dev/docs/storefronts/themes/product-merchandising/gift-cards)
and [notification guidance](https://help.shopify.com/en/manual/online-store/themes/customizing-themes/common-customizations/add-gift-card-recipient-fields).

Gift-card-only purchases skip local delivery scheduling; orders that also contain physical boards
still require a delivery window. When the last physical item is removed, the cart discards its
delivery metadata and any legacy reservation lines. Checkout also repairs older saved digital-only
carts this way, creating a clean cart rather than changing an already-open checkout. Recipient
properties and other customer items are preserved. This prevents legacy delivery reservations
from showing a shipping address or free shipping rate for a gift-card-only purchase. Shopify may
still request a billing address for payment.
Shopify owns checkout, payment, gift-card issuance, and redemption. Verify purchase, notification,
and redemption separately before cutover; the website does not reconcile legacy balances.

When a source of content, metaobject field, or editing workflow changes, update this guide and
the compact map in `AGENTS.md` in the same PR. Keep live credentials and customer data out of docs.
