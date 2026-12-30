# Hybrid CMS / Knowledge Base rollout

This upgrade extends the existing React app; it does not create a separate frontend per workspace. The headless `list_published_articles` and `get_published_article` RPC signatures, columns, aliases and publishing behavior are preserved. The existing `/example` reader still works. No hosted migration, DNS change, domain verification or deployment was performed by this implementation.

## Development approach and research

The existing repository uses custom React navigation, Supabase membership policies, checked article mutation RPCs, immutable publication snapshots, revision history and public/private media buckets. The implementation reuses these boundaries and the current UI, adds lazy-loaded builder/reader modules, and uses native drag/drop with keyboard-accessible move buttons. No new paid service or runtime dependency is required.

Phases implemented: additive database and RLS; settings repository; shared public renderer; three-panel authoring and preview; independent website publication; search and aggregate analytics; regression/security tests and deployment assets.

The supplied reference, https://zapbills.helpdocsonline.com/home, was not accessible through the research tool. The design uses common help-center patterns rather than copied branding. Technical references reviewed December 25, 2026:

- [Supabase full-text search](https://supabase.com/docs/guides/database/full-text-search): weighted PostgreSQL text vectors, indexed matching and query parsing.
- [Netlify external DNS](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/): add the hostname to the site, then configure the DNS records shown by Netlify; external DNS and HTTPS are operator tasks.

## Database prerequisites and migration

Back up the project and test the migration in a disposable Supabase project before production. Confirm each earlier migration has been applied, in this order:

1. `202612220001_initial.sql`
2. `202612220002_publication_snapshots.sql`
3. `202612240001_revision_history.sql`
4. `202612240002_article_templates.sql`
5. **New:** `202612250001_knowledge_base.sql`

Do not rerun migrations already applied. The earlier hosted inspection found the publication/history upgrade missing; check the actual project schema before proceeding. Apply the new migration only after the workspace owner approves the hosted change. The migration runs transactionally, uses lock/statement timeouts, preserves existing rows and public API output, and starts every website unpublished. It adds tags with empty defaults, extends the existing checked save/history functions, and backfills a search index from existing published snapshots. It never publishes an article or a website automatically. On timeout, investigate contention and retry the whole transaction during a maintenance window. Do not drop existing content to recover.

New tables: `kb_websites` (draft and published configuration snapshots), `kb_domains` (pending/operator-verified domain requests), `kb_daily_metrics` (aggregate counts), and private `cms_private.kb_event_limits` (short-lived quotas and deduplication receipts). All public tables have RLS. Admins can read their own settings/metrics; mutations go through checked RPCs. Anon cannot read these tables directly. Public reader RPCs return only published website settings and article snapshots. Existing public content delivery remains available independently of website publication.

Website saves use optimistic revisions, including publish/unpublish. A stale browser must reload before retrying. Category URLs derive from the frozen category name with a stable suffix to avoid naming collisions; renaming a draft category cannot change a live publication. An article's category path changes when the article is explicitly republished under a new category name. Article slug aliases remain supported.

The browser uses only the existing publishable Supabase key. Do not place service-role credentials in any `VITE_*` variable. Sample mode is only enabled when both existing Supabase environment variables are absent; sample content stays in local browser storage and never falls back into real workspaces when a request fails.

## Try the Website Builder

1. Log in as a workspace **admin**. Editors continue managing articles but cannot manage websites, metrics or domains.
2. Publish a few articles through the existing editor. Add comma-separated tags if desired. Draft articles will not appear in the website preview or public reader.
3. Open **Website Builder**. Customize branding, typography, theme, hero, header/footer links and SEO. Upload PNG/JPEG/WebP/GIF assets using the existing public bucket (5 MB max). Public asset URLs are accessible before publication; never upload confidential branding assets there.
4. Add homepage sections. Select a section to configure its heading, item limit, text or CTA. Select published articles for Featured. Drag sections or use the up/down buttons; enable/disable or remove sections as needed.
5. Switch Desktop, Tablet and Mobile previews. The center panel is interactive: browse categories/articles and search. Preview Website opens a larger view. External navigation and feedback are disabled in previews, and previews do not record analytics.
6. Click **Save Draft**. Check that an already-live site has not changed. Custom CSS is isolated in an iframe during authoring; imports, URLs, CSS escapes and HTML are rejected. Use `.kb-card`, `.kb-header`, `.kb-hero`, etc. for styling.
7. Click **Publish Website**, then **Copy Public URL** or **Open Live Website**. Share `/kb/<workspace-slug>` from Webflow or any external site. There is no separate per-workspace build.
8. Verify home, category, article, search, sidebar, breadcrumbs, TOC, previous/next and related article links in an incognito browser. Test feedback and return to the Analytics tab. Add a Recently viewed section to see browser-local reading history.
9. Save a design draft, confirm live remains unchanged, then publish it. **Unpublish Website** hides `/kb` delivery but deliberately leaves the existing headless API publications intact. Unpublish an article separately to remove it from both delivery methods.

Changes made in another tab are protected by stale-revision checks. If a save fails as stale, copy the desired changes before reloading.

## Search and analytics

Real search uses a GIN index and weighted English `tsvector`: title has highest weight, summary/category/tags next, then article text. Queries use `websearch_to_tsquery`, max 100 characters; lists are paginated, at most 50 records per RPC. Suggestions are debounced and use the same published/workspace boundary. Highlighting is rendered as React text, never unsanitized server HTML. Sample/preview search uses a local substring matcher; stemming and ranking can differ from PostgreSQL. Suggestions match complete search terms; there is no fuzzy spelling or prefix index.

Analytics store daily aggregates only, not IPs, account IDs, user agents or full browsing histories. Random session identifiers are scoped to browser session storage; the database stores only day-scoped receipt hashes and bounded counters. Search terms are lowercased/truncated and email-like strings/numbers redacted, but arbitrary names or other sensitive text cannot be automatically identified reliably. Do not encourage visitors to enter confidential information into search.

`Do Not Track` disables event collection. Views are counted once per article/session/day; a vote is accepted once per article/session/day. Search success/no-result classification is computed by the server. The server caps each session at 120 accepted events/day, each workspace at 300/minute and 20,000/day, and search dimensions at about 100/day (excess grouped as “other searches”). Old receipts are removed on the next accepted event; aggregate retention is 400 days on active workspaces. For inactive workspaces, operators may periodically delete expired rows. Quota enforcement is serialized in PostgreSQL and does not trust a caller-supplied result count or client-side limiter.

These bounds limit database growth and repeat submissions even when a client rotates UUIDs. They are not bot identification, DDoS protection or exact unique-person measurement. A determined attacker can consume the collection quota or skew aggregate counts. Use provider/network abuse controls if public traffic warrants it. Rejected events never block reading; analytics do not need a paid service. Counters and searches remain advisory, not billing-grade measurements.

## Optional custom domains

The default generated URL needs no custom-domain settings. For an optional domain:

1. Save a hostname such as `help.example.com` in Website Builder → Custom Domain. This creates **pending** status and a fresh TXT verification token. Resubmitting a hostname resets verification.
2. In Netlify Domain management, add that hostname as an alias of the existing deployment. Configure the exact CNAME target Netlify shows. Set `_cms-verify.<hostname>` TXT to the token shown in the builder. Wait for DNS propagation and valid HTTPS. Avoid redirecting every alias to the CMS hostname; custom hosts must retain their hostnames.
3. Set optional `VITE_CMS_HOSTNAME` to the canonical hostname used for CMS administration, without scheme, path or port (for example `your-studio.netlify.app`). Rebuild. Other hostnames use the public domain resolver rather than the CMS login. Leave this variable unset if not using custom domains. Use the canonical hostname for administration and Supabase authentication redirects.
4. An authorized operator must independently verify DNS ownership (TXT), the CNAME, Netlify alias assignment and HTTPS. Only then may the operator set `kb_domains.status='verified', verified_at=now()` for the **exact workspace, hostname and current verification token**. There is no browser API granting verification. Do not mark a domain verified just because it was entered in the CMS. Domain ownership must be rechecked after DNS/hosting changes; revoke stale mappings.
5. Verify the custom domain's `/`, `/category/<category-slug>` and `/article/<article-slug>` routes. Domain resolution requires a published website. Default `/kb/<slug>` URLs remain available.

DNS provisioning, automated ownership polling, certificate management and periodic re-verification are external/operator work. The UI accurately reports database pending/verified status; it does not simulate checks. One requested domain per workspace and one workspace per domain are supported.

## Netlify deployment

Keep `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` configured as before. Do not change their values merely to deploy this feature. `VITE_CMS_HOSTNAME` is optional as described above. Supabase authentication redirect allowlists must continue including the actual CMS origin and `/reset-password` callback.

Run `npm ci`, `npm run test:local`, then `npm run build`. For Git-connected Netlify, keep the existing `npm run build` command and `dist` publish directory. For manual deployment, upload the **entire generated dist folder**, including `_redirects` and `_headers`. These new public assets reproduce the existing SPA fallback and security headers even when `netlify.toml` is not part of a manual upload. Deep-link directly to an article after deployment to confirm the SPA fallback. The existing Netlify CSP and headers are preserved.

Deploy the database migration before deploying code that saves tags or website settings. Keep the migration as a reviewed versioned change. If rolling the frontend back, keep the additive tables; do not drop data as an emergency rollback. Older article clients that omit tags preserve the existing tags; restoring a historical revision from before tags were introduced correctly restores an empty tag list.

## Validation and limits

`npm run test:local` runs the existing local UI/unit suite and real PostgreSQL checks using PGlite. Network access and real Supabase clients are blocked in unit tests. New tests cover website publication boundaries, stale saves, editor/admin separation, workspace isolation, domain verification restrictions, FTS, tag publication/history, analytics validation/redaction/caps, sample isolation and builder/reader interactions. Existing article, template, revision, media and legacy API tests remain in the suite. `npm run test:browser` optionally launches an installed Chromium/Chrome/Edge with an isolated temporary profile and sample-only production build served locally with the exact deployment security headers. External page requests are blocked; screenshots are written to ignored `test-results/`. Set `KB_TEST_BROWSER` if Chromium is installed at a nonstandard path. This checks the actual iframe at all three viewport widths, interactive preview, search suggestions/results/highlighting, public deep links, metadata, feedback, TOC and mobile overflow. `npm run test:live` is reserved for the existing explicitly configured disposable fixtures, never the production workspace.

Hosted Supabase execution, real storage uploads, Netlify HTTPS/deep links and real DNS require post-deployment smoke tests. The current reader is a client-rendered SPA: metadata updates in the browser, but server-rendered SEO/social cards, generated sitemaps and HTTP 404 status codes are not implemented. Missing pages show an in-app 404 with Netlify's SPA HTTP 200 fallback. Fonts use installed/system families; no external font subscription is required. Large preview libraries load authorized published content in batches; public visitors fetch paginated summaries and individual articles. Analytics are bounded as above, not a high-volume telemetry platform.

## Files

- `supabase/migrations/202612250001_knowledge_base.sql`: schema, policies, RPCs, indexing, tag/history extension and quotas.
- `src/kb.js`: settings/public repositories, sample isolation, configuration validation, preview search and recent history.
- `src/WebsiteBuilder.jsx`, `src/website-builder.css`: three-panel builder, live preview, analytics and domain settings.
- `src/KnowledgeBase.jsx`, `src/kb.css`: shared responsive public renderer and routes.
- `src/App.jsx`: lazy routes, admin sidebar entry and navigation guards.
- `src/Editor.jsx`, `src/content.js`, `src/data.js`: revisioned tags and reusable upload URLs.
- `src/kb.test.js`, `src/WebsiteBuilder.test.jsx`, `scripts/kb-checks.mjs`, `scripts/test-publication.mjs`: regression coverage.
- `scripts/test-kb-browser.mjs`, `package.json`, `.gitignore`: optional isolated Chromium smoke test and ignored screenshots.
- `public/_redirects`, `public/_headers`: manual Netlify deployment support.
- `README.md`, `.env.example`, this guide: rollout and configuration documentation.

The pre-existing `src/Templates.test.jsx` working-tree change was preserved.


## Company public URLs

The company deployment now serves `/knowledge-base` (default) or `/blog`, selected
under Website Builder > Customization > Website type. Publish the configuration
to change the live URL. Both entry paths resolve to the published website type;
they are alternative addresses for one website, not separate content collections.
Article, category, search, query string and pagination paths remain supported.
The old `/kb/<workspace-slug>` address for the configured company redirects in the
browser to the clean address, including deep links. Other workspaces keep their
existing `/kb/<workspace-slug>` addresses. Existing delivery RPCs are unchanged.

Set `VITE_PUBLIC_WORKSPACE_SLUG` in Netlify build environment to the company's
existing workspace slug (defaults to `recall-ai`), then rebuild/deploy. This is a
public routing identifier, not a credential. No database migration is needed.
Sample mode maps the sample workspace. The API & delivery CMS screen has been
removed; the underlying APIs and the example reader remain available.

The ZapBills Help Center layout is shared by preview and the live reader. Existing
sections and content are retained. Choose Standard to use the existing light/dark
theme. Set Contact support URL to your real support page or mailto address to show
support links in the header and footer. No support destination is assumed.


### Responsive homepage cards

Website Builder > Customization includes **Desktop grid columns** (2, 3, or 4;
default 3) and **Card size** (Compact, Comfortable, or Large). Tablet category
layouts use two columns and phones use one. These settings follow the normal
draft/publish flow and require no database migration. Existing configurations
receive the defaults when read; no categories, articles, or sections are added.

When both Recent and Popular sections are enabled, their first instances share
a row at the first one's configured position on desktop and stack on smaller
screens. Other sections and stored section order are retained. The help-center
layout now honors the selected light/dark theme. Reduced-motion preferences
disable the card zoom animation. Builder iframe previews use the same styling
and responsive breakpoints as the published reader.


### Category cards, integration steps and FAQs

Open **Website Builder > Category settings** to select a CMS category and edit
its display title, description, icon, action text, display order, layout and
published article order. Create categories and assign articles in the existing
Categories/Articles screens. No category names or article content are hardcoded.
Cards and sidebar navigation no longer show article counts.

These presentation fields live in the existing website configuration JSON and
follow its Save Draft/Publish Website workflow. They do not rename categories,
change public URLs or expose unpublished articles. No migration is needed.
Settings match the frozen category name on published articles, so the builder
also lists historical published category names after a CMS category is renamed.
Update the corresponding settings when deliberately moving articles to a newly
named category. Categories without published articles stay absent publicly.

Choose **Integration steps** for ordered horizontal cards and same-category
previous/next step navigation, or **FAQ accordion** for complete answers opened
inline. Ordering uses published article IDs; unlisted/new publications follow
by publication date. FAQ content is fetched from the existing public article
endpoint only when opened. Preview uses the same rendering and draft settings.

The article editor now has **Insert video** for HTTPS hosted MP4/WebM video URLs.
Images use the existing media picker. Videos retain browser playback controls,
load on demand, and are sanitized; script embeds and arbitrary iframes remain
unsupported. Deploy both the application and updated CSP headers to allow HTTPS
video playback. A video must be accessible to the visitor at its supplied URL.
