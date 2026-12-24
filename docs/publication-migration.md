# Upgrade the existing CMS database

The configured hosted project was checked read-only on 24 December 2026: password login succeeded with an Admin membership in Recall AI, but `articles.revision` and `article_revisions` were absent. No hosted content, passwords, or schema were changed by this check.

## Apply in order

Use the Supabase project dashboard SQL Editor or an authorized Supabase administration connection. A browser publishable key and a CMS Admin login cannot perform schema migrations.

1. Confirm the target project and take a database backup using your normal backup procedure. Pause editing during the upgrade.
2. If setting up a **new empty project**, first apply `supabase/migrations/202612220001_initial.sql`. Skip this step for the existing configured project: its initial schema already exists.
3. Apply the entire `supabase/migrations/202612220002_publication_snapshots.sql` once. It preserves articles/workspaces, backfills current published versions, reserves existing public URLs, adds revision conflict checks, and makes public media immutable through CMS credentials.
4. Apply the entire `supabase/migrations/202612240001_revision_history.sql` once. It backfills one current revision per article, records subsequent saves, and adds a workspace-checked restore function. Earlier versions that were never recorded cannot be recovered.
5. Both files run in transactions with lock timeouts. If a lock timeout occurs, stop active writes and retry the failed file. Do not blindly rerun a successful migration. With Supabase CLI migration tracking, use the team's normal migration workflow instead of mixing manual and CLI application.
6. Reload the CMS. Open an existing article, save a draft, verify the public version is unchanged, publish deliberately, and use Revision history to preview/restore an older save. Restore must leave the current publication unchanged. Use a disposable test project for destructive/isolation checks.

The publication migration preserves the public RPC names, arguments, return columns, article IDs, and existing URLs. Direct writes to `articles` by old clients are intentionally disabled; integrations that write must use the checked RPCs. Review this if you have custom writers outside this app.

## Password recovery

In Supabase Authentication URL Configuration, allow the exact CMS recovery URLs you use, for example `http://127.0.0.1:5173/reset-password` and `https://your-cms.example/reset-password`. Configure the corresponding Site URL and email delivery. The app sends the recovery email through Supabase, handles `PASSWORD_RECOVERY`, and updates the password using the recovery session. Expired links require another reset request. No password is embedded in source or frontend configuration.

## Verification

Run `npm.cmd run test:local` and `npm.cmd run build`. The PostgreSQL tests apply all three actual migrations and check preservation, publication boundaries, stale edits, revision history, restore, and workspace isolation. DOM tests cover editing, duplication, restore, filters, and mocked Supabase authentication/recovery.

These local checks do not certify hosted Auth email delivery or hosted RLS/Storage behavior. Follow `docs/hosted-verification.md` for separate disposable-project testing. The CMS still loads all working articles before filtering/paginating in the browser; history itself is fetched in pages of 20.

Revision history is not a backup: deleting an article also deletes its revisions. Restoring a revision whose category was removed sets that article to Uncategorized. A conflicting historical slug causes a safe failure; current content is preserved.
