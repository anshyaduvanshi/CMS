# Content Studio

A reusable React + JavaScript headless CMS prototype. Teams create content in a private workspace; their own websites retrieve published articles through Supabase's HTTP API and decide how they look.

**Local prototype, not yet approved for real multi-company use.** Automated PostgreSQL policy tests are included. Hosted Supabase Auth, PostgREST and Storage must also pass the live checks in your own test project before onboarding companies. No Supabase project, Netlify site, company website, domain or DNS has been created or changed.

## Try it locally first

Install Node.js 24 LTS, then open a terminal in this folder:

```sh
npm install
npm run dev
```

On Windows PowerShell, use `npm.cmd` instead of `npm` if script execution is disabled. Open the localhost address printed by Vite, usually `http://127.0.0.1:5173`.

With no Supabase environment variables, the application opens in **sample mode**. The sample ZapBills workspace is an example, not an integration with a real ZapBills product. Its guides are fictional and labeled as sample content. You can create, edit, preview, publish, unpublish and delete local articles, manage categories, and try image uploads. `/example?workspace=zapbills-sample` displays only local published articles.

Sample changes are stored in this browser's local storage. They do not sync to Supabase or another device. The demo is not an authentication or privacy boundary: anyone using the browser can inspect its local data, including simulated private files. Do not put confidential material into sample mode. Large sample images may exceed browser storage limits; use Supabase for real media. To reset the sample, remove the `content-studio-sample-v1` item in browser developer tools → Application → Local Storage. Demo content is never automatically imported into a real workspace.

## December 2026 upgrade

Research and implementation notes: [CMS feature research](docs/cms-feature-research.md). Apply all migrations in order using [the upgrade guide](docs/publication-migration.md), including on an existing project. The initial schema alone is no longer sufficient.

Added revision history with preview and restore, independent draft duplication, category/status filters, slug search, sorting, collection pagination, and Supabase password recovery.

Workspace templates now support create, preview, edit, duplicate, and delete through the existing rich-text editor. See [template setup and migration prerequisites](docs/template-migration.md). The template migration is prepared for review and must not be applied to hosted Supabase without approval.

## What this version does

- Email/password login through Supabase Auth; workspace selection for users assigned to several companies.
- Admin and Editor roles. Both manage content, workspace templates, categories and media. Admins also rename their workspace. Provisioning accounts, assigning memberships and changing roles are operator tasks using SQL, not self-service UI features.
- Reusable Article fields: title, workspace-scoped slug, summary, category, rich-text content, author display name and draft/published status.
- New article slugs generate from the title automatically. Saves normalize custom slugs and generate a URL when the field is blank, including a unique fallback for titles without Latin letters/numbers. Editing a title keeps an existing saved URL unchanged; duplicate slugs are still rejected.
- Tiptap editor: headings, bold/italic, lists, links, code blocks, undo/redo and multiple inline images.
- Preview, publishing, unpublishing, deletion, search and status filters.
- Independent drafts created from workspace templates, a blank article, or built-in Blog Post, Setup Guide, Troubleshooting Guide, Release Notes, API Documentation and FAQ starters. Customize a starter to save an editable workspace copy.
- Category creation, renaming and deletion. Reassign articles before deleting a category they use.
- Public and private image libraries with upload and private-file deletion, a 5 MB size limit, and PNG/JPEG/WebP/GIF validation. SVG is rejected.
- Dashboard counts and recently updated content.
- Published-content list and slug endpoints, plus a small example website at `/example`.
- SQL migrations, RLS policies, Netlify configuration and automated checks.

**Publishing behavior:** Save draft keeps the current public snapshot unchanged. Publish changes explicitly replaces it. Unpublish removes it from delivery. Stale saves, restores, publishes and deletes are rejected. Revision history records saved versions; restore creates a new draft without changing the live version. Deletion permanently removes the article and its history. Public images are immutable through CMS credentials; upload a new image URL for replacements.

## The architecture in plain language

```mermaid
flowchart LR
    Editor[Company editor] --> Studio[React CMS]
    Studio --> Auth[Supabase Auth]
    Studio --> DB[PostgreSQL + workspace RLS]
    Studio --> Storage[Supabase Storage]
    Website[Company website] --> API[Published-only API functions]
    API --> DB
    Website --> Public[Public image bucket]
```

React is the editing interface. Supabase Auth verifies the user and gives the browser a session token. PostgreSQL stores content; Row Level Security decides what each logged-in user can read or change. Storage holds image files. Netlify serves the built React application; no custom Netlify backend or service-role key is required.

Every article and category has a `workspace_id`. Memberships connect Auth users to workspaces and roles. A user belonging to company A cannot directly read company B's articles, including B's published articles, through the private table interface. Public delivery is separate: anyone can intentionally read B's **published** articles through the delivery endpoints. Public content is public; a workspace slug is not a password.

Anonymous visitors have no table privileges. Two narrowly scoped SQL functions return an explicit set of public fields and always filter by both workspace slug and published status. These functions use `SECURITY DEFINER`, so their explicit filters and grants are security-critical. Helper functions live in an unexposed `cms_private` schema with a fixed empty search path. Do not expose that schema in the Data API settings.

A composite foreign key prevents an article from using another company's category. An article's workspace cannot be changed after creation. Slugs are unique per workspace, so two companies can both publish `getting-started`.

Templates are starter text copied into a new article, not live references. The author field is public display text, not an authenticated audit identity. The status and publication timestamps are enforced by database constraints/triggers.

The schema starts with an `articles` table intentionally. A future custom-content feature can add workspace-owned content-type definitions and validated field schemas, with a versioned delivery API. It will require migrations and UI work; arbitrary types and fields are **not implemented** today. The application is not hardcoded to knowledge-base categories or ZapBills outside the explicitly named sample fixture.

## Connect Supabase

1. Create a fresh Supabase project in your own account. Use a separate test project before real company data. Free plans are suitable to evaluate this prototype; review current usage quotas and billing in your provider dashboards.
2. In Supabase's SQL Editor, after approval, apply all four files in `supabase/migrations/` in filename order, once each; see [the upgrade guide](docs/publication-migration.md). The first migration is `supabase/migrations/202612220001_initial.sql`. It creates tables, policies, functions and the `cms-public` / `cms-private` buckets. Do not run it twice against an already migrated database. With the Supabase CLI, the same timestamped migration can instead be applied with your normal `supabase db push` workflow.
3. Under Authentication → Providers, enable email/password authentication. Disable public signup because this version has no self-service onboarding. Keep email confirmation enabled for normal invitations. For an operator-created test user, explicitly confirm the account using the dashboard if appropriate. The application does not trust editable user metadata for authorization.
4. Under Authentication → Users, create the first user with an email and a strong password. Arrange password delivery/reset outside chat. Real teams should follow their normal account provisioning process. The login screen supports password recovery through Supabase email. Configure the recovery redirect URLs and email delivery as described in the upgrade guide.
5. Open `supabase/provision.example.sql`, replace its example email, workspace name and workspace slug, then run it in the SQL Editor. The user must exist first. This creates an Admin membership. For a second company, use a different workspace name/slug and owner. The file is a provisioning example, not an automatic migration.
6. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from your project API settings. A modern publishable key is preferred; a legacy `anon` key also works. These are browser-visible project identifiers, protected by RLS. **Never use a secret key or `service_role` key in a `VITE_` variable, a browser script, a commit or chat.** Both variables must be provided together.
7. Set Supabase Auth's Site URL to your local URL for testing, then your CMS URL when deploying. Configure only the redirect URLs you intend to use. This app signs in with passwords and handles password-recovery callbacks at `/reset-password`; OAuth and invitations are not implemented.
8. Restart `npm run dev`. You will now see the real login screen. Sign in, select your workspace and create categories/articles. Real workspaces begin empty.

To create an **Editor**, create their Auth user first. Then run the commented Editor insert in `supabase/provision.example.sql`, with the actual workspace slug and editor email. Changing a role or revoking a membership is also an operator SQL task. Do not grant browser users write access to `workspace_members`.

RLS on `storage.objects` is supplied by Supabase and must stay enabled. The migration adds workspace-aware storage policies; it does not replace policies for unrelated applications. Use a fresh dedicated project or review all existing permissive policies before applying this to a shared project.

## Public and private media

| Library       | Who can view it?                                                          | Article insertion |
| ------------- | ------------------------------------------------------------------------- | ----------------- |
| `cms-public`  | Anyone with the URL, including before publication and after unpublishing  | Allowed           |
| `cms-private` | Workspace members through authenticated access or short-lived signed URLs | Not supported     |

Paths start with the workspace UUID: `workspace-id/random-id.png`. Only members of that workspace can list, upload or delete its objects. Uploads do not overwrite existing files. The library displays the 100 most recent files in each bucket; full media search and pagination are future improvements.

Private previews use five-minute signed URLs. Such a URL is a temporary bearer link: anyone it is shared with can use it until expiry. The CMS never stores private signed URLs in articles. The editor only inserts public images, and publication rejects content containing the private bucket name as an extra safeguard. This is not a general data-loss prevention system: editors remain responsible for what they publish or link externally.

The browser checks file size, allowed MIME type and image signature. Supabase buckets independently enforce MIME and size limits even if someone bypasses the interface. The storage service does not validate image signatures through these SQL policies; hardened server-side image decoding, malware scanning and sensitive-image classification are not part of this prototype. Files remain media objects, never executable application code.

HTML is sanitized with DOMPurify when saved through the UI, in the preview, and on the example website. API clients can write directly to their own content tables, so website developers must **always sanitize returned HTML too**. RLS is an authorization control, not an HTML sanitizer. The renderer allows a limited set of content tags and attributes.

## Connect a company website

Your website needs only:

- Your Supabase project URL.
- Its public publishable key (or legacy anon key).
- The company's workspace slug, e.g. `astonous`.

No CMS login or private credential belongs in a public website. A company can use React, WordPress, plain JavaScript, or another framework. The endpoint remains the same.

List published articles:

```js
const projectUrl = 'https://YOUR-PROJECT.supabase.co';
const publicKey = 'YOUR_PUBLISHABLE_KEY';

async function contentRequest(name, parameters) {
  const response = await fetch(`${projectUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(parameters),
  });
  if (!response.ok)
    throw new Error(`Content request failed (${response.status})`);
  return response.json();
}

const articles = await contentRequest('list_published_articles', {
  workspace_slug: 'astonous',
  page_size: 20,
  page_offset: 0,
});

const [article] = await contentRequest('get_published_article', {
  workspace_slug: 'astonous',
  article_slug: 'our-first-blog',
});
```

List results contain `id`, `title`, `slug`, `summary`, `category` (name or null), `author`, `published_at` and `updated_at`. Single-article results also contain `content` (HTML). Both endpoints return arrays. An unknown workspace, missing slug or unpublished item returns `[]`. The list endpoint defaults to 20 rows, caps requests at 100 rows, and accepts a nonnegative offset. Ordering is publication time descending, then ID.

Check for a missing article before rendering. In React, display titles and summaries as normal text, and sanitize the HTML body:

```jsx
import DOMPurify from 'dompurify';

function ArticlePage({ article }) {
  if (!article) return <p>Article not found.</p>;
  return (
    <article>
      <h1>{article.title}</h1>
      <p>{article.summary}</p>
      <div
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(article.content),
        }}
      />
    </article>
  );
}
```

See `src/PublicSite.jsx` and `src/data.js` for the complete working example, including loading/error/empty states and pagination. After connecting Supabase, visit `/example?workspace=YOUR-SLUG`. Click a card to load one published article by slug. The example uses a separate Supabase client that never inherits the CMS login session. Copying this integration to an independent website requires that website's normal build and deployment; nothing here changes a company website automatically.

The API is public read access, not per-company API-key access management. Do not store restricted content as published content. There is no custom rate limiter, usage dashboard, webhook or CDN invalidation layer. Unpublishing removes future database API results immediately, but cannot retract content already downloaded or cached by another website. Public image URLs likewise stay public until their files are deleted, and copies/caches may persist.

## Tests and verification

```sh
npm test
npm run test:security
npm run build
```

`npm test` runs sanitizer, validation, template and sample data tests plus React UI tests for creating, previewing, publishing, unpublishing and deleting an article, category management, search and the sample website.

`npm run test:security` applies the **actual migration** to PGlite (embedded PostgreSQL) with minimal Supabase Auth/Storage schema stubs. It tests anonymous access, own-workspace editor CRUD, cross-company access, role escalation, category ownership, publication filters, storage paths and bucket configuration. It does not use a fake JavaScript authorization layer. However, the schema stubs do not implement Supabase's HTTP services, tokens or file handling.

### Required live Supabase check before onboarding companies

1. Use a disposable Supabase test project with this migration applied.
2. Create two test workspaces, A and B, and a separate test user for each. Assign A's user the Editor role. Neither test user may belong to the other workspace.
3. Copy `.env.test.example` to `.env.test.local`. Fill the test project URL/public key, workspace IDs/slugs and test-user credentials **locally**. This file is ignored by Git. Do not use production credentials and do not paste it into chat.
4. Run `npm run test:live`. The script signs in as the test users, creates temporary article/media fixtures, tests public/editor/cross-company HTTP access, and removes its fixtures in `finally`. It uses no privileged key. A failed protection could affect test workspace settings, which is why a disposable project is required. Review any cleanup error and remove remaining `cms-test-` fixtures from the test project.
5. In a real browser, repeat the manual checks below. Record your results before declaring multi-company readiness.

### Manual acceptance checklist

- Sign in as each company; verify only its workspaces, drafts, categories and private media appear.
- As Editor, attempt workspace rename and confirm it fails. As Admin, confirm it works for your own workspace.
- Create an article from each template. Edit one and confirm the other articles are unchanged.
- Create and rename a category. Deletion of a category in use must fail.
- Upload several valid images, insert two into an article, preview it and publish it.
- Try SVG, a renamed non-image file and a file larger than 5 MB; the upload must fail.
- Open the example website in a signed-out/private window. Draft slugs must return no content; published content must work.
- Unpublish and refetch the article; it must disappear. Change the workspace slug in the API request; it must not return the first company's article.
- Try to list, sign or download another company's private file using the other login. It must fail. Public image URLs should intentionally work without login.
- Navigate away with unsaved edits and verify the warning. Check keyboard navigation and narrow/mobile layouts.

**Verification limits:** local DOM tests are not full browser visual tests. Live checks require your account and are not automatically implied by a passing production build. Review existing grants/policies and re-run the security checks after any authorization change.

## Deploy to Netlify when you are ready

This repository is Netlify-ready; deployment is not performed for you.

1. Push the source to your own Git repository, excluding all `.env` files. Commit `package-lock.json` for repeatable installs.
2. Create a new Netlify site connected to that repository. Use build command `npm run build`, publish directory `dist`, and Node 24. `netlify.toml` supplies these defaults plus single-page routing and security headers.
3. Add the two public `VITE_SUPABASE_*` variables under Netlify's build environment settings. They are embedded at build time. Rebuild whenever they change. Never add a service-role key to this frontend.
4. Deploy to the generated Netlify preview/site URL first. In Supabase Auth, update the Site URL and any intended redirect URLs. Run the live security checks and manual browser acceptance checks against your test environment before using real data.
5. A custom domain or changes to an existing company website are separate decisions. No domain or DNS change is required to evaluate the prototype.

The production Content Security Policy allows Supabase's standard `*.supabase.co` endpoints. If you use a custom Supabase domain or self-hosted service, explicitly update `connect-src` in `netlify.toml` for that origin. Images are permitted from HTTPS sources. Netlify applies these headers; Vite's local server does not reproduce Netlify hosting configuration.

## Project map

```text
src/App.jsx                  CMS screens, authentication and workspace selection
src/Editor.jsx               Rich-text editor, image insertion and preview
src/PublicSite.jsx           Example public website
src/data.js                  Supabase repository, delivery client and local sample data
src/content.js               Templates, sanitization and input validation
src/styles.css               Responsive interface styling
supabase/migrations/         Schema, API functions, RLS and bucket policies
supabase/provision.example.sql  Operator-run workspace/user membership example
scripts/test-security.mjs    PostgreSQL policy tests without an account
scripts/test-live.mjs        Opt-in hosted Supabase HTTP integration checks
netlify.toml                Build, routing and browser security headers
```

## Intentionally not implemented

Custom content types/fields, self-service registration and invitations, approvals, autosave, scheduling, multilingual content, per-company API-key management, usage analytics, audit logs, media-reference tracking, complete media pagination, collaborative editing. Concurrent article mutations use revision checks and reject stale changes. The editor loads workspace content into memory, appropriate for a prototype; large installations need server-side search and pagination. Production operations also need backup/restore procedures, monitoring, abuse controls and an account lifecycle process.

## Reference documentation

The implementation follows the official [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security), [database function guidance](https://supabase.com/docs/guides/database/functions), [Storage access-control guidance](https://supabase.com/docs/guides/storage/security/access-control) and [Tiptap React setup](https://tiptap.dev/docs/editor/getting-started/install/react). These explain the underlying services; this project's migration and tests define its specific access rules.

## Hosted knowledge bases

Workspace administrators can now design and publish a hosted help center alongside the existing headless API. Read [the Knowledge Base rollout guide](docs/knowledge-base.md) for the new migration, Website Builder workflow, analytics limits, optional domains, and manual Netlify deployment. The hosted migration has not been applied automatically.
