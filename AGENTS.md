# Project agent instructions

## Developer questions

- Treat questions and requests for advice as read-only. Answer first. Before making any changes based on the answer, ask whether the developer wants the proposed change and wait for explicit confirmation.
- A follow-up question does not expand the scope of an active task. Continue work the developer has already authorized without implementing additional suggestions.

## Before editing

- Use [one writable worktree per independent PR](docs/deployments.md#worktrees) and one editing chat per worktree. Codex handles setup. Read-only questions and reviews need no new checkout or handoff. Never switch the primary checkout to a PR branch or edit shared files there.
- Inspect `git worktree list --porcelain`, `git status -sb`, the current chat's attachments and writable workspace roots. Use Node 22 throughout. Prefer Codex's native Worktree mode for creating and attaching an isolated checkout based on `main`. Use the current chat's clean detached worktree in place. Never move another chat or copy its pending edits.
- For a new change, run `npm run worktree:start -- codex/short-name` from that worktree. Choose a fresh name if it exists. For an open PR, verify its head on GitHub and use `npm run worktree:resume -- <head-branch>`. Never use start to resume or guess a branch from a directory name.
- Review the [startup checks](docs/deployments.md#checking-for-interrupted-sessions) printed by `worktree:start`. Run `npm run worktree:status` to repeat them without starting a change. Report possible leftovers and incomplete checks. Confirm the editor, process and PR state before recovery. Never stop a process, prune a checkout, remove a lock or bypass a handoff based only on the report.
- If another chat owns the checkout, stop before editing. The previous editor must stop writes and run `npm run worktree:handoff` there. Accept the supplied command once, then verify the branch, commit and uncommitted work. Use [the handoff procedure](docs/deployments.md#resuming-an-open-pr) for older checkouts. Never assume an idle server or clean Git status authorizes a takeover.
- If the current chat lacks native creation, run start or resume from the primary checkout with `--local` for an ignored checkout under `.worktrees/`. Attach the resulting worktree with `attach_worktree` when available. Confirm the intended directory is writable and attached before editing. An attachment alone does not grant write access. Never default to a sibling outside the workspace.
- Target the verified checkout explicitly for edits, commands, tests, commits and pushes. Only initialize trusted code because setup installs dependencies and copies ignored local credentials. Use `npm run worktree:setup` only to refresh your own checkout. Preserve existing edits and report unresolved conflicts.
- When resuming a PR merged outside Codex, [finish its local cleanup](docs/deployments.md#retiring-a-preview) before reusing the branch name or port.

## Project context

- This repository contains the All ABoard VA website, built with Astro and TypeScript and deployed to Vercel.
- Astro owns the site presentation; Shopify owns products, inventory, carts, checkout, and orders.
- Read `README.md` for setup and architecture, `SHOPIFY.md` for commerce integrations, and `MIGRATION.md` for migration status when relevant to the task.
- Shared UI lives in `src/components/`, routes in `src/pages/`, commerce code in `src/lib/shopify/`, and brand styles in `src/styles/global.css`.

## Maintaining content

- Read [content management](docs/content-management.md) before changing content or operational settings. Edit the authoritative source rather than adding a code override for Shopify-managed content.
- Shopify Admin → Content → Metaobjects owns announcements (`announcement_banner`), delivery settings (`delivery_schedule/default`), tour settings and prices (`tour_schedule/default`), and shared closures (**Blackout dates → Business blackout dates**, `booking_blackouts/default`).
- Native gift-card products belong in the charcuterie collection and Headless publication; `/gift-certificates` discovers them using Shopify’s `isGiftCard` flag. Recipient and send-date prompts live in the Astro product form and use native Shopify line properties; theme settings do not configure them. See the content guide for maintenance.
- Gift-card amount choices come from Shopify variants. The gift-card price guide reads published charcuterie variants and `tour_schedule/default`; maintain prices in Shopify, not in page copy. See the content guide for serving groups and approximate-price calculations.
- Shopify products, product metafields, collections, and publication settings own the commerce catalog. The Signature Boards showcase uses the Charcuterie catalog’s product tag `category:signature-boards`; keep the same products in Charcuterie and Headless. Generated tour date products, bundles, and on-tour variants are managed by synchronization code. Delivery windows have no reservation inventory or capacity limits; validate them against the delivery schedule and shared blackouts.
- Serving counts belong in Shopify `custom.serving_count`: on the product for a single-size board, on each variant for a multi-size board. Keep both definitions readable by Storefront. Titles, variant names, and descriptions do not own serving counts. See the content guide for migration and maintenance.
- Shared call-to-cancel guidance lives in `src/components/CancellationNotice.astro`; the business phone in `src/data/site.ts` is authoritative. Keep policy/FAQ wording aligned; forms and email do not cancel bookings or orders.
- Shared food-care and gift-card redemption guidance lives in `src/components/FoodCare.astro` and `src/components/GiftCardTerms.astro`; keep the FAQ and food-waiver wording aligned as described in the content guide.
- Marketing copy lives in `src/pages/`; company details in `src/data/site.ts`; ingredient options in `src/data/board-customizations.json`; tour choices in `src/data/tour-options.ts`; policies and source/amendment metadata in `src/data/policies.json`; and press in `src/data/press.ts`.
- Custom-board requests email the business through Resend; they do not create Shopify drafts or orders. Maintain the staff recipient/invoice link in `src/data/site.ts` and email content in `src/lib/custom-board-request.ts`. Staff create and send any quoted Shopify invoice manually; see the content guide.
- Footer newsletter signups email `site.email` through Resend; they do not add Shopify subscribers or send visitor emails. Maintain the form in `NewsletterSignup.astro` and notification handling in `src/lib/newsletter.ts`; see the content guide.
- Announcement edits take about a minute to appear. Tour schedule edits need catalog reconciliation as described in the guide; delivery schedule and shared blackout checks read settings directly. Repository edits require deployment.
- Preserve booked inventory, bundle relationships, and order history. Schedule edits do not cancel existing bookings. Do not rerun setup/import scripts with stale defaults for routine maintenance.
- Update the relevant guide when content ownership, fields, behavior, or maintenance workflows change. Keep `README.md` as the documentation index, `SHOPIFY.md` as the integration runbook, and `MIGRATION.md` as cutover/history context. Use linked guides for detail; no separate `.ai/rules/` layer is needed for this project.

## Pull requests and deployment

- Read [deployments and preview review](docs/deployments.md) for the full workflow. Use PRs targeting `main`; Vercel deploys branch pushes as previews and `main` as Production.
- Before opening a PR and on every update, review the full diff for [both PR check labels](docs/deployments.md#pr-check-labels). Pass each applicable `--label` to `gh pr create`, then confirm the labels on GitHub. Both can apply. Add missing labels and manually remove any that no longer apply after a scope change or revert.
- Add `catalog test required` for changes to catalog content or display, including effects from shared styles and Shopify data. Leave it off for unrelated changes.
- Add `check links` whenever the PR adds, changes or removes any link, including external and Markdown links. Check navigation, generated links, routes, redirects and anchor targets. Automatic detection on same-repository PRs can miss changes.
- Before merging, verify **Vercel** and **Tests and build** on the latest commit. Require **Catalog parity** for catalog changes and **Internal links** for link changes. Review affected catalog pages and report both label decisions and check results in the handoff.
- Open the PR's Vercel bot comment → **Preview** to review the site. **Ready** opens deployment details. Confirm the deployment matches the latest PR commit and include the preview URL, affected routes, and validation results in the handoff.
- In the final handoff, include both the PR link and a direct link to an affected page on the PR's Vercel preview site. For multiple affected pages, include the most useful review links.
- For open PRs, include matching local review links from `npm run --silent preview:url` in the PR worktree. Verify the branch, server and routes, leave that preview running for review, and report missing configuration. Local links follow that worktree until cleanup.
- As part of every authorized merge, confirm GitHub reports `MERGED`, then [retire the preview](docs/deployments.md#retiring-a-preview) without waiting for a separate request. From another checkout run `npm run worktree:finish -- <head-branch>`. For Codex-managed worktrees, complete removal through the app's worktree controls. Verify the PR's Astro Node process has exited, the port is free, and the local worktree and merged branch are gone. Report the result or any blocker alongside the Production checks.
- Preserve unrelated servers, the primary checkout, uncommitted work, private files and remote branches. Never force worktree removal. On closure without merge, stop the PR preview and retire the clean worktree but keep the local branch.
- Set required Vercel environment variables for **both Preview and Production**, and redeploy each affected environment after changes. GitHub Actions credentials are configured separately.
- Confirm the configured external services before write-based preview testing: shared Shopify or email credentials can affect live services. Keep internal navigation relative so reviews stay on the preview host.

## Development and validation

- Follow the existing components, brand styles, and integration patterns.
- Use `npm run check` for Astro and TypeScript validation and `npm run build` to validate the production build.
- Run the relevant `test:*` scripts from `package.json` when changing the behavior they cover.
- Keep credentials and private data out of source control and tool output. Use `.env.example` for configuration names; server secrets must never use the `PUBLIC_` prefix.

## Local development server

- Keep at most one Astro server per worktree. Port 4330 belongs to the primary checkout. Linked worktrees reserve ports from 4331 upward.
- Check the assigned port with `lsof -nP -iTCP:PORT -sTCP:LISTEN` and the listener's directory with `lsof -a -p PID -d cwd`. Reuse the correct server. Never stop another worktree's server or override host or port.
- Start a server only for validation or review, using `npm run dev` when the port is free. After `.env` or branch changes, stop this worktree's server with `npm run dev -- stop`, verify the port is free and restart. Stop temporary validation servers when finished.
