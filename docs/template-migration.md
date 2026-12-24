# Workspace article templates

## Approval and prerequisites

`supabase/migrations/202612240002_article_templates.sql` is prepared locally and **has not been applied to hosted Supabase**. Apply it only after the user explicitly approves the hosted migration. This feature does not require changing passwords, memberships, workspace names, or public delivery endpoints.

The target database must already have these migrations, in order:

1. `202612220001_initial.sql` — workspaces, memberships, articles, authorization helpers, and media.
2. `202612220002_publication_snapshots.sql` — separate working drafts/publications and article revision checks.
3. `202612240001_revision_history.sql` — article history and restore.

The earlier local checks found the configured hosted project missing the publication/history upgrades. That project has not been rechecked or changed as part of the template implementation. Confirm its migration state before deployment; applying the template migration alone cannot fix missing prerequisites. See [the existing upgrade guide](publication-migration.md). Never rerun successful migrations blindly.

After approval, back up the database using your existing procedure, apply any missing prerequisites with their approval, then apply the full template migration through your normal Supabase migration workflow or SQL Editor. The file runs in one transaction and has lock/statement timeouts. If it fails, resolve the reported issue and retry the unapplied file. Deploy/rebuild the frontend and perform the acceptance checks below.

## What editors can do

Admin and Editor workspace members can create, preview, edit, duplicate, and delete templates on the existing Templates page. Template editing uses the same Tiptap editor, public image picker, sanitization, preview, and unsaved-change warnings as article editing. There are no publication controls for templates.

Each saved workspace template has a name, description, and HTML content. Template names/descriptions are shown in the chooser; only the content is copied into a new article. The author, article title, category, and URL belong to the new article and are filled in through the normal editor.

The Create article dialog offers a blank article, built-in starter templates, and the current workspace's saved templates. Choosing one opens an **unsaved draft** with independent content. Save draft persists it through the existing article repository. Publishing still requires an explicit Publish action. Changing or deleting a template cannot modify any existing article, publication, or article revision.

Setup Guide, Troubleshooting Guide, Release Notes, and API Documentation are included as built-in starters. Existing Blog Post and FAQ choices remain. Built-ins are shared read-only application content; **Customize** opens an editable copy, and **Save template** stores that copy in the current workspace. Migration does not populate or overwrite workspace data with starter/sample content.

## Storage and authorization

- Real templates live in `public.article_templates`, scoped by `workspace_id`. RLS uses the existing `cms_private.is_member` helper, so both existing Admin and Editor roles can manage only their own workspace's templates.
- Anonymous clients have no template table privileges. Templates are never exposed through the public article API.
- Column grants and an update trigger prevent moving template identities/workspaces and control timestamps/revision numbers. CMS updates and deletes include the expected revision; a stale or deleted record produces an error rather than overwriting newer changes. Direct authenticated API clients must include the revision predicate too.
- Articles do not reference templates with a foreign key or shared content object. Deleting a template is permanent and does not remove copied articles. Template revision numbers detect conflicts; a separate template history/restore feature is not included.
- Sample templates use the existing browser-local sample store with a separate templates collection. Older sample stores gain an empty collection without replacing articles. Sample templates are never imported into real workspaces. Sample mode is not a privacy boundary and remains limited by browser storage capacity.
- HTML is sanitized on template save, preview, and copying into an article. Database/API clients can still supply raw HTML; renderers must retain sanitization. Existing publication checks continue to reject private media.
- Template queries are independent of article loading. Until the migration is installed, the Templates page reports a setup error and disables workspace template writes; blank articles and built-in starters remain available. Other missing article migrations remain separate blockers.

## Verification and acceptance

Run:

```sh
npm.cmd run test:local
npm.cmd run build
```

The embedded PostgreSQL suite applies all four migrations and checks existing data/public responses, membership isolation in both directions, anonymous denial, Admin/Editor CRUD, immutable workspace/identity fields, validation, stale edits/deletes, and article/history independence. UI tests exercise creation, preview, editing, duplication, deletion, draft creation from a saved template, missing-migration fallback, and workspace-switch loading isolation. Existing publishing, history, authentication, and slug tests remain part of the suite.

After deployment, use a disposable test project with two workspaces to repeat create/edit/duplicate/delete and cross-workspace access checks over hosted Supabase. Create an article from a saved template, save it as a draft, then edit/delete the template and confirm the article retains its content and remains unpublished. Publish the article explicitly and verify the public API. Check the bold login footer on desktop and mobile. Local DOM/PostgreSQL tests and a production build do not verify hosted HTTP services or browser layout.
