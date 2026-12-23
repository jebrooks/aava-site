# Deployments and preview review

The repository is [jebrooks/aava-site](https://github.com/jebrooks/aava-site). The connected Vercel
project is [aava-site](https://vercel.com/jebrooks-projects/aava-site).

## Pull requests and previews

1. [Prepare a worktree](#worktrees), make the change, and run local checks. `npm run build` runs Astro
   checks and produces the Vercel build output.
2. [Review both check labels](#pr-check-labels), push the branch and open a PR against
   `main`. Include each applicable label in `gh pr create` and confirm it appears on GitHub.
   Vercel builds branch pushes and updates its PR comment when the preview is ready.
3. Wait for **Vercel** and **Tests and build** to pass on the latest commit. Require
   **Catalog parity** for catalog changes and **Internal links** for link changes.
4. In the PR conversation, find the **vercel** bot comment and click **Preview** in the Actions
   column. **Ready** opens deployment details, where build status and logs can be inspected.
5. Verify the deployment commit matches the current PR head before testing. Add the preview URL,
   affected routes, and validation results to the PR handoff. Report the outcome of each
   labeled check, including the reason for any skip.
6. Provide matching [local review links](#local-pr-review) from the PR's own worktree.
   Verify that checkout and leave its server running for review.
7. After an authorized merge, [retire the local preview](#retiring-a-preview) and
   [verify Production](#production-and-scheduled-work). Report both results.

For a verified example of these links, see the [Vercel comment on PR #18](https://github.com/jebrooks/aava-site/pull/18#issuecomment-6899782748).
Use each PR's current comment rather than copying that example's hostname for another change.

If the comment is missing, open the Vercel project → Deployments, find the branch/commit with
environment **Preview**, and open its deployment URL. If protection requests authentication,
sign in with an account that has project access or ask the project owner for authorized access.
Access-protection settings are managed in Vercel and are not defined in this repository.

There is a preview per branch/deployment, rather than one fixed hostname for every PR.
`https://aava-site.vercel.app` is the primary project alias; use the actual PR preview URL to review
unmerged work. Internal navigation stays on the host being visited. Canonicals, sitemap URLs, and
social metadata deliberately use `https://www.allaboardva.com`, the intended canonical domain;
that configuration alone does not establish that DNS cutover is complete.

## PR check labels

Review the full diff before opening a PR and on every update. Choose each label independently.
For example, a navigation link change needs `--label "check links"`. A price display change
needs `--label "catalog test required"`. A product card with a new link needs both flags.

| PR to `main` | Check | What runs |
| --- | --- | --- |
| Every PR | **Tests and build** | General tests, including `npm run test:links`, and the production build |
| `catalog test required` | **Catalog parity** | `npm run test:catalog` and `npm run check:catalog` |
| `check links` | **Internal links** | `npm run check:links` against a development server started by this job |

Manual runs and merge groups run all three checks. Neither labeled check depends on the other.

### When to run catalog tests

Use the effect on what customers see to decide whether to apply **`catalog test required`**.
File paths alone can miss changes to shared styles or data.

| Change | Catalog label |
| --- | --- |
| Product listings, cards, detail pages, images, prices, serving counts, options or availability | Add |
| Shopify queries, collection membership, tags, gift-card discovery or sync logic that changes catalog content | Add |
| Shared CSS or components that change how products appear | Add |
| Documentation, site navigation, unrelated forms or cart controls with no catalog impact | Leave off |

For a mixed PR, add the label if any part affects the catalog. If the impact is unclear, review
the affected pages and keep the label when a catalog effect is plausible. The tests cover
signature tags, product images and Shopify product membership. Check layout and content
visually on desktop and mobile too. The comparison checks product handles and cannot detect
layout issues.

### When to check links

Apply **`check links`** whenever a PR adds, changes or removes any link, including external
and Markdown links. Review navigation, link text, destinations, query strings and fragments.
Look for indirect changes in generated URLs, shared data, routes, redirects and anchor IDs.

On PRs from this repository, **Detect link changes** scans the full diff when the label
is missing, except on the run that removes it. A match adds the label and starts
**Internal links** in the same run. Detection can miss changes, especially links assembled
from data. Confirm the label on GitHub after creating or updating the PR and add it if needed.

The full crawl follows internal `<a href>` links across the rendered site. It reports broken
pages, missing anchors and absolute internal links. Check external destinations and Markdown
links separately because the crawler skips external sites and repository files.

### Updating labels on GitHub

Use the PR's Labels menu or the commands below, which also work with older GitHub CLI versions
where `gh pr edit` fails on Projects (classic). Replace `NUMBER` with the PR number.

To add both labels without replacing other labels, use the following command. For a single
label, include only that name in the array.

```sh
printf '%s' '{"labels":["catalog test required","check links"]}' | \
  gh api --method POST repos/jebrooks/aava-site/issues/NUMBER/labels --input -
```

After a revert or scope change, manually remove only the label that no longer applies.
For a PR that no longer affects the catalog, run

```sh
gh api --method DELETE 'repos/jebrooks/aava-site/issues/NUMBER/labels/catalog%20test%20required'
```

For a PR that no longer changes links, run

```sh
gh api --method DELETE 'repos/jebrooks/aava-site/issues/NUMBER/labels/check%20links'
```

Manually adding or removing a label starts a new run without a push. Wait for the latest
run, including after a label change on the same commit.

## Worktrees

Give each independent PR one writable worktree and one editing chat. Multiple windows can
review the same PR. Only the assigned editor should change files, install dependencies, run
the server or commit. Read-only work needs no setup.

### Starting a new change

1. Check `git worktree list --porcelain`, `git status -sb` and the chat's attached workspaces.
   Use Node 22 (`nvm use`). Prefer a [Codex Worktree](https://learn.chatgpt.com/docs/environments/git-worktrees)
   based on `main`. For a new chat, select **Worktree** and **main** under the composer.
   Codex normally starts with a detached HEAD. Leave the primary checkout and other chats alone.
2. From that clean, detached worktree, run `npm run worktree:start -- codex/update-footer`.
   The helper verifies the current `origin/main` and creates a fresh branch in place.
   A registered checkout, local branch, remote branch or saved remote-tracking ref with that
   name blocks start. Choose another name for unrelated work.
3. If native creation is unavailable in the current chat, Codex can run
   `npm run worktree:start -- codex/update-footer --local` from the primary checkout.
   This creates `.worktrees/update-footer` inside the workspace. Git must ignore the folder.
   Astro's watcher and TypeScript exclude the local checkout's own nested worktrees.
4. Attach the printed directory to the chat using `attach_worktree` when available and
   verify it is writable within this session. An attachment alone does not change sandbox
   permissions. Run `git status -sb` and `git log -1 --oneline` there before editing.
   Work, test and commit in that directory. Publish with `git push -u origin HEAD`.

### Checking for interrupted sessions

`worktree:start` runs a read-only check before creating a branch or checkout. Run
`npm run worktree:status` from any checkout to repeat it without starting work.

- Each row shows the branch or detached checkout, directory, local edits, editor assignment
  and reserved port. Missing or prunable checkouts, locks, unfinished setup and duplicate
  reservations deserve a closer look. A reserved port with a stopped preview is normal.
- The report compares Node working directories and TCP listeners with Astro's recorded PID
  and port. It checks matching servers with a short local request to `/robots.txt` and
  verifies the linked worktree's response header. A mismatched listener, stale PID or
  unresponsive preview needs investigation. Node processes without listeners can be tools
  or builds. Their presence alone does not mean a session crashed.
- When GitHub CLI is available, the check looks for the linked branches among the 100 most
  recent PRs into `main`. Check GitHub directly for older PRs. An unavailable process
  check or GitHub lookup leaves that part of the report incomplete.

Warnings about other worktrees allow independent work to continue. Resolve warnings in
the target checkout before starting there. If the shared port lock persists for five
seconds, setup stops before creating a branch. Verify which command owns a lock before
considering recovery.

The report never allocates ports, stops servers, clears locks, transfers ownership or
prunes worktrees. Confirm the previous editor has stopped, preserve unfinished changes and
verify the PR head before [resuming](#resuming-an-open-pr) or [retiring](#retiring-a-preview)
a checkout. Leave unrelated processes alone.

### Resuming an open PR

Use the exact head branch from GitHub. Run `npm run worktree:resume -- codex/update-footer`.
The helper requires an open, same-repository PR into `main` and checks the live remote tip and
any local tip against the PR commit. If they differ, inspect the history and preserve local
commits. A closed PR or stale tracking ref cannot recreate a checkout.

- **Same chat.** Resume the assigned worktree. If setup was interrupted before the first push,
  run `npm run worktree:setup` there. This only refreshes the current editor's checkout.
- **Another chat.** The current editor stops writing and runs `npm run worktree:handoff`
  inside its checkout. Give the printed command to the receiving chat. It runs
  `npm run worktree:resume -- codex/update-footer --handoff CODE`. Issuing another code
  or accepting the handoff invalidates the previous code. Verify the existing files, branch,
  commit and port, then attach the same directory to the receiving chat. Leave the preview up.
  The previous chat can still review but must stop editing.
- **No checkout.** Resume in a fresh detached Codex worktree at `origin/main` or the matching
  PR head. If native creation is unavailable, append `--local` from the primary checkout.
  Resume restores only the verified PR branch.
- **Older checkout without an editor record.** Confirm the prior editor has stopped and the
  checkout is the intended one before using `--handoff unclaimed`. This cannot override a
  recorded editor. If the prior chat is unavailable, preserve the checkout and coordinate
  recovery with the owner. Never clear another editor's record or guess a code.

Editor records and operation locks live in Git metadata. Codex uses the chat ID. In a shell
without a session ID, set `export AAVA_WORKTREE_OWNER="shell-$$"` once per terminal.
These checks prevent accidental overlap. Other editors and arbitrary scripts can bypass them.
For an interrupted operation, verify that no setup, resume, handoff or cleanup is running
before removing the specific empty lock directory named in the error.

### Dependencies and local settings

Start and resume reserve a port and run `npm ci` on first setup or after a lockfile, Node ABI or
processor architecture change. Stop that preview before reinstalling. Setup initializes
a missing `.env` from the primary checkout when available. Only run
setup on trusted code. The copy is private to your user, must be ignored by Git in both
places, and is never overwritten or synchronized. Check for missing or stale settings before
testing. Separate local servers can still share the same live Shopify and email services.

### Codex edit safeguard

Codex reads [AGENTS.md](../AGENTS.md) before starting work. The optional
[project hook](../.codex/hooks.json) adds a check before patches, common direct shell writes
and branch switches in the primary checkout or another editor’s worktree. After updating the primary checkout, review
the definition, [guard](../.codex/guard-worktree.mjs) and [editor checks](../scripts/worktree-owner.mjs). Trust the project and hook
through [Codex hook review](https://learn.chatgpt.com/docs/hooks#review-and-trust-hooks)
(`/hooks` in Codex CLI). Review again when the definition changes. Start a fresh session
to pick up the guidance. Until trusted, the hook is skipped. Arbitrary scripts, dynamic
shell commands and other editors can still change the primary checkout.

## Local PR review

Run `npm run --silent preview:url` inside the PR worktree. Port 4330 belongs to the primary
checkout. Each linked checkout reserves an available loopback port starting at 4331.
For example, two PRs can serve `http://127.0.0.1:4331/booking` and
`http://127.0.0.1:4332/booking` simultaneously. These URLs work on this computer while the
servers run. Each reflects local edits in its own directory. Each active preview uses
its own Astro Node process. Creating a worktree reserves a port without starting a server.

1. Check `lsof -nP -iTCP:PORT -sTCP:LISTEN` using the assigned port. If occupied, confirm
   the process directory with `lsof -a -p PID -d cwd`. Reuse the server for this checkout.
   Never stop an unrelated listener or override the port.
2. If free, run `npm run dev`. After changes to `.env` or a branch change, stop this
   checkout's server with `npm run dev -- stop`, confirm the port is free and restart.
3. Check the affected routes, then share matching local and Vercel links and any configuration
   gaps. Leave the PR server running for review. Stop temporary validation servers.

`npm run check:links` uses this worktree's running preview. `npm run check:catalog` can also
start a temporary server. Both verify the checkout using a development response header.
An explicit target (`SITE_CHECK_URL`, `CATALOG_PAGE_URL` or a URL argument) bypasses that
identity check for intentional remote reviews. Astro serves pages and same-site APIs together.

The reservation is stored in the worktree's Git metadata until removal. If another app
takes the port while the server is stopped, resolve the conflict before restarting. For a
stale allocation lock, verify no setup or preview command is allocating a port before
removing the empty lock directory named in the error.

### Retiring a preview

Codex runs cleanup as part of the merge, even if the Production deployment is still pending.
If someone merges on GitHub, cleanup runs when Codex next handles that PR on this machine.
GitHub cannot stop a local process by itself.

1. Record the PR head branch, checkout and assigned port before merging. Confirm the merge
   on GitHub. A queued merge or an open PR still needs its preview.
2. From the primary checkout or another checkout with the helper, run
   `npm run worktree:finish -- codex/update-footer` using the actual head branch.
   If only the PR has the helper, run `node /path/to/pr/scripts/worktree.mjs finish codex/update-footer`
   from the primary checkout.
3. Verify the listener is gone with `lsof -nP -iTCP:PORT -sTCP:LISTEN`. Confirm the checkout
   is absent from `git worktree list` and the merged branch is absent from
   `git branch --list codex/update-footer`. Report any remaining resources.

The helper uses GitHub CLI to match the latest PR into `main` with the local branch and
commit. It checks Astro's recorded PID, URL, preview identity, working directory and listening
port before sending that process `SIGTERM`. It waits for exit and a free port before removing
the clean worktree and releasing its port reservation. Only a confirmed merge deletes the
matching local branch. Closing without merging keeps that branch. Remote branches are untouched.

An unknown listener, mismatched PR or locked checkout blocks cleanup. Local edits, untracked
files and private files outside generated directories block removal even after the preview
stops. An unchanged copy of the primary `.env` is safe to remove. Preserve changes or exports
before retrying. Never force worktree removal or stop another checkout's server.

The helper removes only its own `.worktrees/` checkout or the matching legacy sibling
created by an earlier version. For Codex-managed worktrees it stops the verified process
and reports that app cleanup remains. Use the app's worktree controls for the clean,
unused checkout. After confirming removal, delete the merged local branch only if its tip
still matches the PR head. Verify both results before reporting cleanup complete.
If another editor owns the checkout, obtain a handoff from that window. For an already
merged or closed PR, use its code with `worktree:finish -- codex/update-footer --handoff CODE`.

### Local environment coverage

Vercel environment variables do **not** automatically populate the ignored local `.env`. Keep
`.env.example` as the variable-name contract, copy only the needed values from an authorized
source, and restart the development server after edits. Do not overwrite a populated `.env`
with the example or commit credentials. These are the functional groups:

| Local feature | Configuration |
| --- | --- |
| Published catalog, product pages, gift amounts, carts | `PUBLIC_SHOPIFY_STORE_DOMAIN`, `SHOPIFY_STOREFRONT_ACCESS_TOKEN`; use the intended API version and collection handle |
| Announcements, gift-guide tour prices, delivery settings, tour settings and tour inventory | Same store plus `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` (or the optional `SHOPIFY_ADMIN_ACCESS_TOKEN` fallback) |
| Catalog, delivery and tour maintenance | Correct `SHOPIFY_DELIVERY_LOCATION_ID`, `SHOPIFY_STOREFRONT_PUBLICATION_ID`, and relevant collection IDs/handle |
| Physical on-tour board fulfillment | Server-only `SHOPIFY_TOUR_BOARD_LOCATION_ID` for the dedicated bus location; required in both Vercel Preview and Production and in local/script configuration when testing or synchronizing this feature |
| Contact, inquiry, footer signup and custom-board request email | `RESEND_API_KEY` and `CONTACT_EMAIL_FROM` using an approved, verified sender |
| Manual cron testing | `CRON_SECRET` and the relevant Shopify credentials/IDs; this performs catalog writes |
| Webhook verification | `SHOPIFY_WEBHOOK_SECRET` or the configured app client secret; Shopify cannot deliver to a loopback-only URL |

Browsing products and checking availability do not require Resend. A configured Admin client
credential pair does not also require the legacy Admin access token. Cron does not run on a
schedule locally; deployed webhooks and scheduled jobs continue to operate on their configured
Vercel endpoints. BotID uses development behavior locally, so test its deployed protection on
Vercel. Local checkout still hands off to Shopify-hosted checkout, and shared Shopify/email
credentials can affect the same services as Production. Use read-only checks for ordinary local
preview validation; verify service targets before any submission or reconciliation.

### Physical on-tour board rollout

Use this standing sequence for fulfillment changes to existing counterparts. It preserves
compatibility between Production checkout/sync code and Shopify data. The November 21
prototype and subsequent live rollout are recorded separately in the
[results](transactional-test-results-2026-11-21.md).

1. Create the dedicated bus/On tour board fulfillment location with the legitimate preparation
   address. Keep public pickup and local delivery disabled there. Configure the separate
   zero-cost Virginia-only board fulfillment method with the exact title **Charcuterie provided on your tour — pickup arranged by phone**; it must not offer customer home delivery. Its eligibility
   is product status ACTIVE plus variant title ENDS_WITH **On tour**, with no product-type/tag
   requirement. Preserve **Fulfillment** as the final option so titles match; fail closed if
   merchant reordering makes the intended rate unavailable.
2. Set server-only `SHOPIFY_TOUR_BOARD_LOCATION_ID` to that location's real GraphQL ID in
   **both Preview and Production**, plus the ignored local `.env`/maintenance script environment
   when used. Never invent a location ID or publish the private preparation address as a
   customer pickup point. Redeploy each affected Vercel environment after setting the variable.
   Synchronization performs a read-only location preflight before any writes: the configured
   location must exist, be active, fulfill online orders, and differ from the ordinary
   `SHOPIFY_DELIVERY_LOCATION_ID`. A setup failure must stop before shipping-flag or inventory
   location changes; sharing a legitimate preparation street does not mean reusing its ID.
3. Deploy the compatible Production checkout, cron and webhook synchronizer code **before**
   applying changes to existing active On tour variants' shipping/location flags. The
   old Production synchronizer could revert a premature physical-board migration. Preserve all product/source
   IDs, prices, inventory and booking history; use the read-only sync plan before applying.
4. Migrate/reconcile the existing counterparts only after that deployment, then verify their
   physical fulfillment and dedicated location/rate. Tour seat/bus service stays non-shipping
   and non-taxable; food stays taxable. Billing must remain the customer's genuine address.
5. Verify the same unpaid tour-plus-board checkout with Virginia, Maryland and DC billing.
   Require $6.49 food tax on a $59 board under the current 11% rule, $0 tour-service tax and $0
   tour-board fulfillment. Check selected, Arrange by phone/default and private custom Virginia
   pickup paths, all explicitly tentative and phone-coordinated on both booking and native
   checkout. Also check tour-only/included-sandwich bookings: no default NorthSide address or
   delivery address may be introduced. Missing location, wrong rate, changed address or an
   unsupported destination must fail usefully. Record the live counterpart/method checks after
   migration; the passed prototype is not evidence that all live products have been migrated.

The pre-cleanup rate audit matched 44 live variants plus one QA variant among 645 total, with
zero ordinary/service/gift matches. The QA fixture was then archived/unpublished; the rule now
covers 22 ACTIVE products/44 live targets and zero QA targets. Routine sync is
broader than the initial active migration: its observed plan included 69 targets across 35
members, with 25 inactive targets; review the actual dry run before routine maintenance.

Do not introduce a home-delivery calendar into booking or enable native public warehouse
pickup. Ordinary-board delivery zones remain separate; the owner authorized removing the ten
DC ZIPs from both native delivery and the authoritative schedule while retaining Virginia 20598;
the recorded save/readback and native checkout checks passed. Maintain both settings together
for any future service-area change. See [tax maintenance](virginia-tax-maintenance.md) and
[pickup ownership](content-management.md#tour-pickup-addresses-and-phone-coordination).


## What runs where

| Mechanism | Responsibility |
| --- | --- |
| Vercel GitHub integration | Build and host previews; deploy the production branch |
| [PR checks](../.github/workflows/catalog-parity.yml) | Tests and build on all PRs targeting `main`. [Separate labels](#pr-check-labels) select catalog tests and the full internal crawl. Manual runs and merge groups run all three checks. |
| `vercel.json` | Redirects and production cron schedules |
| `astro.config.mjs` | Server-rendered Astro with the Vercel adapter and a strict local port per worktree |

The catalog comparison and link crawl use the GitHub Actions credentials described in
[SHOPIFY.md](../SHOPIFY.md#github-catalog-parity-gate). Vercel handles deployment.
GitHub branch rulesets control enforcement of required checks separately from the workflow.

Review navigation, changed layouts at desktop/mobile widths, images, and relevant forms or booking
flows. `/tour-booking-preview` is an isolated review page within a deployment, not the deployment
itself; the customer planner is on `/experiences` and continues to `/booking`.

## Environment variables — Preview and Production

**Set every required Vercel application environment variable for both Preview and Production.**
In the project, open **Settings → Environment Variables** and select both environments when
adding a shared value, or supply a deliberately different value for each. A variable scoped only
to Production is unavailable to PR previews. Redeploy the affected environments after adding or
changing values; existing deployments retain their previous configuration.

Use [`.env.example`](../.env.example) as the variable-name contract. Configure the applicable
Shopify Storefront/Admin credentials, domain, API version, collection/location/publication IDs,
Resend sender credentials, webhook secret, and cron secret. Optional fallback variables are
identified in that file. Prefer the Dev Dashboard Client ID/secret authentication path; the
Admin access-token fallback is optional. Use `.env` separately for local development and scripts.
Keep secrets server-only and out of PR descriptions, logs, screenshots, and source control.

Check which Shopify store, publication, and email sender each environment uses before tests that
write data. A Preview deployment is not a separate Shopify sandbox: with shared credentials,
forms, bookings, catalog syncs, and email can affect the same external services as Production.
Custom-board form tests send staff email through Resend but create no Shopify draft/order;
testing a staff-created invoice is a separate Shopify write. Use an explicitly configured test
store/payment setup for transaction testing.
Current environment values and isolation must be checked in Vercel; they are not recorded here.

## Production and scheduled work

Keep the Vercel Production Branch set to **`main`** under project Git settings. Merging an approved
PR into `main` triggers the production deployment. Verify its commit, Ready state, and critical
routes after the merge. Recent repository deployment records confirm production deployments for
merged PR commits; check project settings when changing the deployment arrangement.

Vercel runs configured cron jobs on Production, not automatically on PR previews:

| Endpoint | Daily UTC schedule | Purpose |
| --- | --- | --- |
| `/api/cron/materialize-tours` | 03:00 | Reconcile tour dates and then on-tour board variants |

The endpoint requires `Authorization: Bearer <CRON_SECRET>`. Calling an authenticated endpoint
manually can write to the configured store, including when called on Preview. Inspect results
and Vercel logs for failures, incomplete backfills, or lock contention. See the
[content guide](content-management.md) and [Shopify runbook](../SHOPIFY.md) before reconciliation.

## Troubleshooting and rollback

- **No preview:** inspect the Vercel check, Git integration, deployment authorization, and build logs.
- **Preview missing content or forms failing:** compare Preview variable coverage with Production,
  redeploy after correcting scope, then verify the upstream service and publication configuration.
- If a check was skipped unexpectedly, confirm the exact PR label and inspect the latest
  run after any label or commit change. Add missing labels and keep them while fixing failures.
- If **Catalog parity** fails, inspect the Actions log, Storefront credentials, product
  publication and collection membership.
- If **Internal links** fails, use the reported source and destination to reproduce the issue
  with `npm run check:links` against the [running local site](#local-pr-review).
- **Availability differs from schedule:** check the authoritative metaobjects, shared blackouts,
  and latest production tour sync result before attempting a reconciliation.
- **Regression after release:** restore a known-good production deployment using Vercel's rollback
  controls, or revert the change through a PR. Verify the active deployment and affected flows.
  Rolling back code does not undo Shopify edits, orders, inventory changes, or sent email; reconcile
  external changes separately and preserve customer history.

Update this guide whenever the branch, hosting, environment contract, deployment checks, or
review workflow changes. Do not record transient deployment URLs as a permanent staging address.

## Platform references

- [Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github): branch deployments and PR links.
- [Environment variables](https://vercel.com/docs/environment-variables): environment scopes,
  branch overrides, and redeployment after edits. Ensure shared Preview variables cover all
  intended branches; a branch override can take precedence.
- [Cron jobs](https://vercel.com/docs/schedules/cron-jobs): invocation against Production deployments.
