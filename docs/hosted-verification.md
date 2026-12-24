# Disposable hosted isolation verification

Use **a separate disposable Supabase project**, never Recall AI or real company records. No service-role key is needed by the runner. Local checks do not certify the hosted service.

1. Create a new Supabase project solely for CMS isolation testing. Leave the application's `.env.local` unchanged.
2. After approval, apply all four files in `supabase/migrations/` in filename order, once each, in that project's SQL Editor. Use `TEST_SCHEMA_VERSION=2` for the publication RPC schema (the history migration preserves this API). Version 1 is only for testing the original initial schema in isolation. The hosted runner does not yet exercise the history RPC; run the local PostgreSQL history suite and manually verify restore in this disposable project as well.
3. In Authentication → Users, create and confirm these password users: `cms-isolation-a@example.com` and `cms-isolation-b@example.com`. Use different strong test passwords, saved locally. No email delivery is required. Do not reuse company accounts.
4. Run `supabase/tests/provision-disposable.sql` once. Any existing membership or ID collision aborts the transaction. It creates these exact fixtures:

| Workspace         | UUID                                   | Membership          |
| ----------------- | -------------------------------------- | ------------------- |
| `cms-isolation-a` | `a1100000-0000-4000-8000-000000000001` | A user: Editor only |
| `cms-isolation-b` | `b2200000-0000-4000-8000-000000000002` | B user: Editor only |

5. Copy `.env.test.example` to `.env.test.local`. Set the disposable project URL, publishable key, project reference, acknowledgment string and test passwords. The reference is the hostname before `.supabase.co`. Never share passwords in chat or commit this file.
6. Run `npm.cmd run test:live`. This does **not** run as part of `npm test` or `npm run test:local`. It refuses the application's URL, mismatched project references, nonfixture emails, and users with extra memberships.

For each workspace the runner creates a category, draft and images with a fresh `cms-test-<UUID>` prefix. It checks both A→B and B→A isolation. Anonymous and foreign access to draft tables, private files, signing and writes must fail. Publication lists and individual delivery must return intentionally published content even to another company's user. Public image URLs must work anonymously. **Published does not mean tenant-private.** Signed private previews are temporary bearer links.

Only recorded fixture IDs and paths are cleaned up in `finally`. Empty fixture workspaces/users remain for repeat runs. If interrupted, inspect the printed prefix in the disposable project and remove only its fixtures. Do not run broad deletes against company databases. Retire the disposable project through its dashboard when finished.

A passing test project does not automatically certify a different project's installed policies. Review additional policies and repeat after every migration or authorization change.

Execution status: prepared locally; the operator must create the disposable project/users before hosted verification can run. No hosted tests have been run by this change.
