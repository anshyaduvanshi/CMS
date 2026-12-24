# CMS feature research and implementation

Reviewed official product documentation on 24 December 2026. This implementation adds a focused set of common editorial features to the existing React/Supabase CMS; it does not claim full parity with every CMS product or plan.

| Reference                                                                                               | Relevant capability                                         | Implementation here                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [WordPress revisions](https://wordpress.org/documentation/article/revisions/)                           | Browse and restore saved content                            | Saved revisions, previews, restore as a new working draft                                            |
| [Strapi content history](https://docs.strapi.io/cms/features/content-history)                           | View previous versions and restore content                  | Workspace-scoped history, actor IDs, paginated history, conflict-checked restoration                 |
| [Strapi draft and publish](https://strapi.io/blog/draft-publish-content-history-strapi-5)               | Edit a working draft while published content remains live   | Preserved the repository's publication snapshots; added an unpublished-changes filter and labels     |
| [Contentful versions](https://www.contentful.com/help/versions/)                                        | View and restore entry versions                             | Explicit preview and restore controls; restoration does not publish automatically                    |
| [Supabase password recovery](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail) | Email recovery followed by an authenticated password update | Forgot-password form, callback handling, matching password confirmation, errors and success feedback |

Additional collection improvements: duplicate an article into an independent draft with a distinct slug, combine category/status/text filters, search slugs, sort by title or update time, and browse 20 articles per page. Existing templates, rich-text editing, image insertion, media permissions, categories, workspaces, and public delivery remain in place.

The new SQL migration builds on the existing publication migration instead of changing the public delivery response format. Automated tests verify that publishing and restoration remain separate, foreign-workspace history is inaccessible, stale restores fail, existing data survives upgrades, and members cannot forge revision records.

Not included in this increment: custom content-type builders, localization, timed releases, approval workflows, collaborative editing, self-service invitations, SEO-specific fields, or general audit logging. These require separate product decisions and backend support. No background scheduler, email delivery configuration, or hosted deployment was silently introduced.

See [migration instructions](publication-migration.md) before using the hosted application. The requested account was verified against Supabase; its password was not added to source, fixtures, documentation, or browser storage by the implementation.
