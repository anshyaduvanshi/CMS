import { createClient } from '@supabase/supabase-js';
import {
  articleSlug,
  sanitize,
  validateArticle,
  validateImage,
  validateTemplate,
} from './content';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configurationError =
  Boolean(url) !== Boolean(key)
    ? 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then restart or rebuild the application.'
    : '';
export const configured = Boolean(url && key);
export const supabase = configured ? createClient(url, key) : null;
// Delivery requests deliberately have no signed-in user's session.
export const delivery = configured
  ? createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'cms-public-delivery',
      },
    })
  : null;
export const sampleWorkspace = {
  id: 'sample-workspace',
  name: 'ZapBills',
  slug: 'zapbills-sample',
  role: 'admin',
};
const sampleCategories = [
  {
    id: 'getting-started',
    workspace_id: sampleWorkspace.id,
    name: 'Getting started',
  },
  { id: 'billing', workspace_id: sampleWorkspace.id, name: 'Billing' },
  {
    id: 'product-news',
    workspace_id: sampleWorkspace.id,
    name: 'Product news',
  },
];
function seed() {
  const now = new Date().toISOString();
  return {
    categories: sampleCategories,
    media: [],
    articles: [
      {
        id: 'sample-1',
        title: 'Welcome to your ZapBills workspace',
        slug: 'welcome-to-zapbills',
        summary:
          'A sample guide to getting your team and billing workspace ready.',
        category_id: 'getting-started',
        content:
          '<p>This is sample content for a fictional ZapBills knowledge base. Replace it with your own verified guidance.</p><h2>A good place to start</h2><p>Bring your team together, organize your content and publish your first article.</p><ol><li>Explore your workspace.</li><li>Create an article from a template.</li><li>Preview and publish when you are ready.</li></ol>',
        status: 'published',
      },
      {
        id: 'sample-2',
        title: 'Create your first invoice',
        slug: 'create-your-first-invoice',
        summary: 'A sample step-by-step guide for a smoother billing workflow.',
        category_id: 'billing',
        content:
          '<p>Sample content only. These steps do not describe a verified ZapBills product workflow.</p><h2>Before you begin</h2><p>Have your customer and billing details ready.</p><h2>Create an invoice</h2><ol><li>Add your customer.</li><li>Add line items.</li><li>Review the details before sending.</li></ol>',
        status: 'published',
      },
      {
        id: 'sample-3',
        title: 'A simpler way to manage subscriptions',
        slug: 'manage-subscriptions',
        summary:
          'Sample product announcement. A place to tell your next story.',
        category_id: 'product-news',
        content:
          '<h2>Something new is coming</h2><p>This draft is sample content and is not available through the public delivery API.</p>',
        status: 'draft',
      },
      {
        id: 'sample-4',
        title: 'Frequently asked billing questions',
        slug: 'billing-questions',
        summary: 'Sample answers to common questions about billing.',
        category_id: 'billing',
        content:
          '<p>Sample content only.</p><h2>Where can I find my invoices?</h2><p>Add verified instructions for your product here.</p>',
        status: 'draft',
      },
    ].map((a) => ({
      ...a,
      workspace_id: sampleWorkspace.id,
      author: 'Sample editorial team',
      created_at: now,
      updated_at: now,
      published_at: a.status === 'published' ? now : null,
    })),
  };
}
const storageKey = 'content-studio-sample-v1';
export function readSample() {
  let state;
  try {
    state = JSON.parse(localStorage.getItem(storageKey)) || seed();
  } catch {
    state = seed();
  }
  // Upgrade existing local samples once, preserving their content and URLs.
  if (!state.publications) {
    state.articles = state.articles.map((a) => ({
      ...a,
      revision: 1,
      published_revision: a.status === 'published' ? 1 : null,
    }));
    state.publications = state.articles
      .filter((a) => a.status === 'published')
      .map((a) => ({
        ...a,
        category:
          state.categories.find((c) => c.id === a.category_id)?.name || null,
      }));
    state.publicSlugs = state.publications.map((a) => ({
      slug: a.slug,
      id: a.id,
    }));
    writeSample(state);
  }
  if (!state.revisions) {
    state.revisions = state.articles.map((a) => sampleRevision(a));
    writeSample(state);
  }
  if (!state.templates) {
    state.templates = [];
    writeSample(state);
  }
  return state;
}
function sampleRevision(article, action = 'draft') {
  const {
    title,
    slug,
    summary,
    content,
    author,
    category_id,
    tags = [],
  } = article;
  return {
    id: crypto.randomUUID(),
    article_id: article.id,
    workspace_id: article.workspace_id,
    revision: article.revision,
    snapshot: { title, slug, summary, content, author, category_id, tags },
    saved_at: article.updated_at,
    action:
      article.revision === article.published_revision ? 'publish' : action,
  };
}
export function writeSample(state) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}
function unwrap({ data, error }) {
  if (error) {
    if (error.code === 'PGRST202')
      throw new Error(
        'A database migration is required. Follow docs/publication-migration.md to update this project.',
      );
    throw new Error(error.message);
  }
  return data;
}
function templateResult(result) {
  if (['42P01', 'PGRST205'].includes(result.error?.code))
    throw new Error(
      'Workspace templates need the article templates migration. See docs/template-migration.md. Blank articles and starter templates are still available.',
    );
  if (result.error?.code === 'PGRST116')
    throw new Error(
      'This template changed or is no longer available. Reopen the latest template before saving or deleting.',
    );
  return unwrap(result);
}
function checkSampleWorkspace(workspaceId) {
  if (workspaceId !== sampleWorkspace.id)
    throw new Error('Sample templates belong to the sample workspace only.');
}
async function allRows(table, workspaceId, order) {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const batch = unwrap(
      await supabase
        .from(table)
        .select('*')
        .eq('workspace_id', workspaceId)
        .order(order)
        .order('id')
        .range(start, start + 499),
    );
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
export function repository(demo) {
  return {
    async templates(workspaceId) {
      if (demo) {
        checkSampleWorkspace(workspaceId);
        return readSample()
          .templates.filter((t) => t.workspace_id === workspaceId)
          .sort((a, b) => a.name.localeCompare(b.name));
      }
      // Load in stable pages, independently of articles so an unapplied template
      // migration cannot prevent access to existing content.
      const rows = [];
      for (let offset = 0; ; offset += 500) {
        const batch = templateResult(
          await supabase
            .from('article_templates')
            .select('*')
            .eq('workspace_id', workspaceId)
            .order('name')
            .order('id')
            .range(offset, offset + 499),
        );
        rows.push(...batch);
        if (batch.length < 500) return rows;
      }
    },
    async saveTemplate(template) {
      const fields = {
        name: (template.name || '').trim(),
        description: template.description || '',
        content: sanitize(template.content),
      };
      validateTemplate(fields);
      if (demo) {
        checkSampleWorkspace(template.workspace_id);
        const state = readSample();
        const current = state.templates.find(
          (t) =>
            t.id === template.id && t.workspace_id === template.workspace_id,
        );
        if (template.id && (!current || current.revision !== template.revision))
          throw new Error(
            'This template changed or is no longer available. Reopen the latest template before saving or deleting.',
          );
        const now = new Date().toISOString();
        const saved = {
          ...fields,
          workspace_id: template.workspace_id,
          id: current?.id || crypto.randomUUID(),
          revision: current ? current.revision + 1 : 1,
          created_at: current?.created_at || now,
          updated_at: now,
        };
        state.templates = [
          ...state.templates.filter((t) => t.id !== saved.id),
          saved,
        ];
        writeSample(state);
        return saved;
      }
      if (template.id && !Number.isSafeInteger(template.revision))
        throw new Error('Reopen the latest template before saving.');
      return templateResult(
        await (
          template.id
            ? supabase
                .from('article_templates')
                .update(fields)
                .eq('workspace_id', template.workspace_id)
                .eq('id', template.id)
                .eq('revision', template.revision)
            : supabase
                .from('article_templates')
                .insert({ ...fields, workspace_id: template.workspace_id })
        )
          .select()
          .single(),
      );
    },
    async duplicateTemplate(template) {
      return this.saveTemplate({
        workspace_id: template.workspace_id,
        name: `${template.name.slice(0, 193)} (copy)`,
        description: template.description,
        content: template.content,
      });
    },
    async removeTemplate(template) {
      if (demo) {
        checkSampleWorkspace(template.workspace_id);
        const state = readSample();
        const current = state.templates.find(
          (t) =>
            t.id === template.id && t.workspace_id === template.workspace_id,
        );
        if (!current || current.revision !== template.revision)
          throw new Error(
            'This template changed or is no longer available. Reopen the latest template before saving or deleting.',
          );
        state.templates = state.templates.filter((t) => t.id !== current.id);
        writeSample(state);
        return;
      }
      if (!template.id || !Number.isSafeInteger(template.revision))
        throw new Error('Reopen the latest template before deleting.');
      templateResult(
        await supabase
          .from('article_templates')
          .delete()
          .eq('workspace_id', template.workspace_id)
          .eq('id', template.id)
          .eq('revision', template.revision)
          .select()
          .single(),
      );
    },
    async workspaces(userId) {
      if (demo) return [sampleWorkspace];
      return unwrap(
        await supabase
          .from('workspace_members')
          .select('role,workspaces(id,name,slug)')
          .eq('user_id', userId),
      ).map((m) => ({ ...m.workspaces, role: m.role }));
    },
    async load(workspaceId) {
      if (demo) return readSample();
      const [articles, categories] = await Promise.all([
        allRows('articles', workspaceId, 'updated_at'),
        allRows('categories', workspaceId, 'name'),
      ]);
      if (articles.some((a) => a.revision === undefined))
        throw new Error(
          'The publication migration is required. Follow docs/publication-migration.md before editing.',
        );
      return { articles, categories };
    },
    async save(article, action = 'draft') {
      const clean = {
        ...article,
        slug: articleSlug(article.slug, article.title),
        content: sanitize(article.content),
        category_id: article.category_id || null,
      };
      validateArticle({
        ...clean,
        status: action === 'publish' ? 'published' : 'draft',
      });
      if (demo) {
        const state = readSample();
        const now = new Date().toISOString();
        const current = state.articles.find((a) => a.id === clean.id);
        if (clean.id && (!current || current.revision !== clean.revision))
          throw new Error(
            'STALE_EDIT: This article changed. Copy your edits, then reopen the latest version.',
          );
        const saved = {
          ...clean,
          id: clean.id || crypto.randomUUID(),
          created_at: clean.created_at || now,
          updated_at: now,
          status:
            action === 'publish' ? 'published' : current?.status || 'draft',
          revision: current ? current.revision + 1 : 1,
          published_revision: current?.published_revision || null,
          published_at:
            action === 'publish'
              ? current?.published_at || now
              : current?.published_at || null,
        };
        if (
          state.articles.some((a) => a.slug === saved.slug && a.id !== saved.id)
        )
          throw new Error('This slug is already used in this workspace.');
        if (
          state.publicSlugs.some(
            (s) => s.slug === saved.slug && s.id !== saved.id,
          )
        )
          throw new Error(
            'This slug is reserved by another article publication.',
          );
        if (action === 'publish') {
          saved.published_revision = saved.revision;
          state.publications = [
            ...state.publications.filter((a) => a.id !== saved.id),
            {
              ...saved,
              category:
                state.categories.find((c) => c.id === saved.category_id)
                  ?.name || null,
            },
          ];
          if (
            !state.publicSlugs.some(
              (s) => s.id === saved.id && s.slug === saved.slug,
            )
          )
            state.publicSlugs.push({ id: saved.id, slug: saved.slug });
        }
        state.articles = [
          saved,
          ...state.articles.filter((a) => a.id !== saved.id),
        ];
        state.revisions.unshift(sampleRevision(saved, action));
        writeSample(state);
        return saved;
      }
      const {
        title,
        slug,
        summary,
        category_id,
        content,
        author,
        tags = [],
      } = clean;
      return unwrap(
        await supabase
          .rpc('save_article_draft', {
            p_workspace_id: clean.workspace_id,
            p_article_id: clean.id || null,
            p_expected_revision: clean.id ? clean.revision : null,
            p_fields: {
              title,
              slug,
              summary,
              category_id,
              content,
              author,
              tags,
            },
            p_publish: action === 'publish',
          })
          .single(),
      );
    },
    async revisions(article, offset = 0) {
      if (demo)
        return readSample()
          .revisions.filter(
            (r) =>
              r.workspace_id === article.workspace_id &&
              r.article_id === article.id,
          )
          .sort((a, b) => b.revision - a.revision)
          .slice(offset, offset + 20);
      const result = await supabase
        .from('article_revisions')
        .select('*')
        .eq('workspace_id', article.workspace_id)
        .eq('article_id', article.id)
        .order('revision', { ascending: false })
        .range(offset, offset + 19);
      if (result.error?.code === 'PGRST205' || result.error?.code === '42P01')
        throw new Error(
          'Revision history needs the 202612240001_revision_history.sql migration. Existing editing remains available.',
        );
      return unwrap(result);
    },
    async restore(article, revision) {
      if (demo) {
        const state = readSample();
        const record = state.revisions.find(
          (r) =>
            r.article_id === article.id &&
            r.workspace_id === article.workspace_id &&
            r.revision === revision,
        );
        if (!record) throw new Error('Revision not found or access denied.');
        const fields = { tags: [], ...record.snapshot };
        if (!state.categories.some((c) => c.id === fields.category_id))
          fields.category_id = null;
        return this.save({ ...article, ...fields }, 'draft');
      }
      return unwrap(
        await supabase
          .rpc('restore_article_revision', {
            p_workspace_id: article.workspace_id,
            p_article_id: article.id,
            p_revision: revision,
            p_expected_revision: article.revision,
          })
          .single(),
      );
    },
    async duplicate(article) {
      const {
        title,
        slug,
        summary,
        content,
        author,
        category_id,
        workspace_id,
      } = article;
      return this.save(
        {
          workspace_id,
          title: `${title.slice(0, 193)} (copy)`,
          slug: `${slug.slice(0, 120).replace(/-$/, '')}-copy-${crypto.randomUUID().slice(0, 8)}`,
          summary,
          content,
          author,
          category_id,
          tags: article.tags || [],
        },
        'draft',
      );
    },
    async unpublish(article) {
      if (demo) {
        const state = readSample();
        const current = state.articles.find((a) => a.id === article.id);
        if (!current || current.revision !== article.revision)
          throw new Error(
            'STALE_EDIT: Reopen the latest article before unpublishing.',
          );
        const saved = {
          ...current,
          status: 'draft',
          published_at: null,
          published_revision: null,
          revision: current.revision + 1,
          updated_at: new Date().toISOString(),
        };
        state.articles = state.articles.map((a) =>
          a.id === saved.id ? saved : a,
        );
        state.publications = state.publications.filter(
          (a) => a.id !== saved.id,
        );
        state.revisions.unshift(sampleRevision(saved, 'unpublish'));
        writeSample(state);
        return saved;
      }
      return unwrap(
        await supabase
          .rpc('unpublish_article', {
            p_workspace_id: article.workspace_id,
            p_article_id: article.id,
            p_expected_revision: article.revision,
          })
          .single(),
      );
    },
    async removeArticle(id, workspaceId, revision) {
      if (demo) {
        const state = readSample();
        const current = state.articles.find((a) => a.id === id);
        if (!current || current.revision !== revision)
          throw new Error(
            'STALE_EDIT: Refresh the article list before deleting.',
          );
        state.articles = state.articles.filter((a) => a.id !== id);
        state.publications = state.publications.filter((a) => a.id !== id);
        state.publicSlugs = state.publicSlugs.filter((a) => a.id !== id);
        state.revisions = state.revisions.filter((a) => a.article_id !== id);
        writeSample(state);
        return;
      }
      unwrap(
        await supabase.rpc('delete_article', {
          p_workspace_id: workspaceId,
          p_article_id: id,
          p_expected_revision: revision,
        }),
      );
    },
    async saveCategory(category) {
      const name = category.name.trim();
      if (!name || name.length > 80)
        throw new Error('Enter a category name of 1–80 characters.');
      if (demo) {
        const state = readSample();
        if (
          state.categories.some((c) => c.name === name && c.id !== category.id)
        )
          throw new Error('That category already exists.');
        state.categories = [
          ...state.categories.filter((c) => c.id !== category.id),
          { ...category, name, id: category.id || crypto.randomUUID() },
        ];
        writeSample(state);
        return;
      }
      unwrap(
        await (
          category.id
            ? supabase
                .from('categories')
                .update({ name })
                .eq('id', category.id)
                .eq('workspace_id', category.workspace_id)
            : supabase.from('categories').insert({ ...category, name })
        )
          .select()
          .single(),
      );
    },
    async removeCategory(id, workspaceId) {
      if (demo) {
        const state = readSample();
        if (state.articles.some((a) => a.category_id === id))
          throw new Error(
            'Reassign articles in this category before deleting it.',
          );
        state.categories = state.categories.filter((c) => c.id !== id);
        writeSample(state);
        return;
      }
      unwrap(
        await supabase
          .from('categories')
          .delete()
          .eq('id', id)
          .eq('workspace_id', workspaceId)
          .select()
          .single(),
      );
    },
    async renameWorkspace(workspaceId, name) {
      if (!name.trim() || name.trim().length > 100)
        throw new Error('Enter a workspace name of 1–100 characters.');
      if (demo)
        throw new Error(
          'Sample workspace settings are fixed. Connect Supabase to manage your company.',
        );
      unwrap(
        await supabase
          .from('workspaces')
          .update({ name: name.trim() })
          .eq('id', workspaceId)
          .select()
          .single(),
      );
    },
    async media(workspaceId, bucket) {
      if (demo) return readSample().media.filter((m) => m.bucket === bucket);
      const rows = unwrap(
        await supabase.storage.from(bucket).list(workspaceId, {
          limit: 100,
          sortBy: { column: 'created_at', order: 'desc' },
        }),
      );
      return Promise.all(
        rows
          .filter((r) => r.id)
          .map(async (r) => {
            const path = `${workspaceId}/${r.name}`;
            const url =
              bucket === 'cms-public'
                ? supabase.storage.from(bucket).getPublicUrl(path).data
                    .publicUrl
                : unwrap(
                    await supabase.storage
                      .from(bucket)
                      .createSignedUrl(path, 300),
                  ).signedUrl;
            return { ...r, path, bucket, url };
          }),
      );
    },
    async upload(workspaceId, bucket, file) {
      await validateImage(file);
      const extension = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
        'image/gif': 'gif',
      }[file.type];
      const name = `${crypto.randomUUID()}.${extension}`;
      const path = `${workspaceId}/${name}`;
      if (demo) {
        const url = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const state = readSample();
        state.media.unshift({ name: file.name, id: name, path, bucket, url });
        writeSample(state);
        return url;
      }
      unwrap(
        await supabase.storage
          .from(bucket)
          .upload(path, file, { contentType: file.type, upsert: false }),
      );
      if (bucket === 'cms-public')
        return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async removeMedia(item) {
      if (item.bucket === 'cms-public')
        throw new Error(
          'Public images are immutable to protect published content. Upload a replacement with a new URL.',
        );
      if (demo) {
        const state = readSample();
        state.media = state.media.filter((m) => m.path !== item.path);
        writeSample(state);
        return;
      }
      unwrap(await supabase.storage.from(item.bucket).remove([item.path]));
    },
  };
}
export async function publishedList(workspaceSlug, offset = 0) {
  if (!configured)
    return workspaceSlug === sampleWorkspace.slug
      ? readSample().publications.slice(offset, offset + 20)
      : [];
  return unwrap(
    await delivery.rpc('list_published_articles', {
      workspace_slug: workspaceSlug,
      page_size: 20,
      page_offset: offset,
    }),
  );
}
export async function publishedItem(workspaceSlug, slug) {
  if (!configured)
    return workspaceSlug === sampleWorkspace.slug
      ? readSample().publications.find((a) =>
          readSample().publicSlugs.some(
            (s) => s.id === a.id && s.slug === slug,
          ),
        )
      : null;
  return (
    unwrap(
      await delivery.rpc('get_published_article', {
        workspace_slug: workspaceSlug,
        article_slug: slug,
      }),
    )[0] || null
  );
}
