import { cleanCategorySettings } from './categorySettings';
import {
  configured,
  delivery,
  supabase,
  readSample,
  writeSample,
  sampleWorkspace,
} from './data';
import { sanitize, slugify } from './content';

export const sectionTypes = {
  hero: 'Hero with search',
  categories: 'Article categories',
  featured: 'Featured articles',
  popular: 'Popular articles',
  recent: 'Recently published articles',
  viewed: 'Recently viewed articles',
  helpful: 'Most helpful articles',
  text: 'Custom text',
  cta: 'Call to action',
};
export const fonts = [
  'Inter, system-ui, sans-serif',
  'Georgia, serif',
  'Arial, sans-serif',
  'Verdana, sans-serif',
];
export function newSection(type) {
  return {
    id: crypto.randomUUID(),
    type,
    heading: sectionTypes[type],
    enabled: true,
    limit: 6,
    text: '',
    label: 'Learn more',
    url: '',
    articles: [],
  };
}
export function defaultConfig(name = 'Knowledge Base') {
  return {
    name,
    siteType: 'knowledge-base',
    layout: 'help-center',
    gridColumns: 3,
    cardSize: 'comfortable',
    categorySettings: [],
    supportUrl: '',
    description: 'Answers and guides from our team.',
    logo: '',
    favicon: '',
    primary: '#2563eb',
    secondary: '#0f766e',
    font: fonts[0],
    fontSize: 16,
    theme: 'light',
    heading: 'How can we help you?',
    subtitle: 'Find answers, setup guides and troubleshooting solutions.',
    heroColor: '#eff6ff',
    heroImage: '',
    searchPlaceholder: 'Search the knowledge base…',
    navigation: [],
    footerLinks: [],
    footer: `© ${new Date().getFullYear()} ${name}`,
    css: '',
    seoTitle: '',
    seoDescription: '',
    sections: ['hero', 'categories', 'featured', 'recent'].map(newSection),
  };
}
export function safeUrl(value, image = false) {
  if (typeof value !== 'string' || /[\u0000-\u0020\\]/.test(value)) return '';
  if (
    image &&
    /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)
  )
    return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (!image && url.protocol === 'mailto:')
      ? value
      : '';
  } catch {
    return '';
  }
}
export function safeCss(value = '') {
  // Custom CSS is rendered in a sandboxed iframe during authoring. Network loads
  // and CSS escape sequences are disabled to keep style customization local.
  return typeof value === 'string' &&
    value.length <= 10000 &&
    !/[@\\<>]|(?:url|image-set|image|src|expression)\s*\(/i.test(value)
    ? value
    : '';
}
export function cleanConfig(input) {
  const d = defaultConfig();
  const c = { ...d, ...input };
  for (const key of [
    'name',
    'description',
    'heading',
    'subtitle',
    'searchPlaceholder',
    'footer',
    'seoTitle',
    'seoDescription',
  ])
    c[key] = String(c[key] || '').slice(0, key === 'name' ? 100 : 1000);
  for (const key of ['primary', 'secondary', 'heroColor'])
    if (!/^#[0-9a-f]{6}$/i.test(c[key])) c[key] = d[key];
  for (const key of ['logo', 'favicon', 'heroImage'])
    c[key] = safeUrl(c[key], true);
  c.font = fonts.includes(c.font) ? c.font : fonts[0];
  c.fontSize = Math.min(22, Math.max(14, Number(c.fontSize) || 16));
  c.siteType = c.siteType === 'blog' ? 'blog' : 'knowledge-base';
  c.gridColumns = [2, 3, 4].includes(Number(c.gridColumns))
    ? Number(c.gridColumns)
    : 3;
  c.cardSize = ['compact', 'comfortable', 'large'].includes(c.cardSize)
    ? c.cardSize
    : 'comfortable';
  c.layout = c.layout === 'standard' ? 'standard' : 'help-center';
  c.supportUrl = safeUrl(c.supportUrl);
  c.theme = c.theme === 'dark' ? 'dark' : 'light';
  c.css = safeCss(c.css);
  c.categorySettings = cleanCategorySettings(c.categorySettings);
  for (const key of ['navigation', 'footerLinks'])
    c[key] = (Array.isArray(c[key]) ? c[key] : [])
      .filter((l) => l && typeof l === 'object')
      .slice(0, 10)
      .map((l) => ({
        label: String(l.label || '').slice(0, 80),
        url: safeUrl(l.url),
      }))
      .filter((l) => l.label && l.url);
  c.sections = (Array.isArray(c.sections) ? c.sections : d.sections)
    .filter((s) => s && Object.hasOwn(sectionTypes, s.type))
    .slice(0, 30)
    .map((s, i) => ({
      id: String(s.id || i),
      type: s.type,
      enabled: s.enabled !== false,
      heading: String(s.heading || '').slice(0, 200),
      limit: Math.min(24, Math.max(1, Math.trunc(Number(s.limit)) || 6)),
      text: String(s.text || '').slice(0, 6000),
      label: String(s.label || '').slice(0, 100),
      url: safeUrl(s.url),
      articles: (Array.isArray(s.articles) ? s.articles : [])
        .filter((id) => typeof id === 'string')
        .slice(0, 24),
    }));
  return c;
}
function unwrap({ data, error }) {
  if (error)
    throw new Error(
      ['PGRST202', 'PGRST205', '42P01'].includes(error.code)
        ? 'Website Builder requires the knowledge base migration. See docs/knowledge-base.md.'
        : error.message,
    );
  return data;
}
const clone = (value) => JSON.parse(JSON.stringify(value));
function sample(id) {
  if (configured || id !== sampleWorkspace.id)
    throw new Error('Sample data is only available in the sample workspace.');
  const state = readSample();
  state.kb ||= { site: null, domain: null, metrics: [], receipts: [] };
  return state;
}
export function websiteRepository(demo) {
  return {
    async load(workspace) {
      if (demo)
        return clone(
          sample(workspace.id).kb.site || {
            revision: 0,
            draft: defaultConfig(workspace.name),
            published: null,
          },
        );
      return (
        unwrap(
          await supabase
            .from('kb_websites')
            .select('*')
            .eq('workspace_id', workspace.id)
            .maybeSingle(),
        ) || {
          revision: 0,
          draft: defaultConfig(workspace.name),
          published: null,
        }
      );
    },
    async save(workspace, site, config, action) {
      if (!['draft', 'publish', 'unpublish'].includes(action))
        throw new Error('Invalid website action.');
      if (action === 'unpublish') config = site.draft;
      const clean = cleanConfig(config);
      if (!clean.name.trim()) throw new Error('Enter a website name.');
      if (
        [...(config.navigation || []), ...(config.footerLinks || [])].some(
          (l) => l?.url && !safeUrl(l.url),
        )
      )
        throw new Error(
          'Navigation links must use HTTPS, mailto, or a local /path.',
        );
      if (config.css && !safeCss(config.css))
        throw new Error(
          'Custom CSS cannot contain imports, URLs, escapes, or HTML.',
        );
      if (
        !demo &&
        new TextEncoder().encode(JSON.stringify(clean)).length > 65536
      )
        throw new Error(
          'Website configuration exceeds 64 KB. Use uploaded image URLs.',
        );
      if (demo) {
        const state = sample(workspace.id);
        const current = state.kb.site;
        if ((current?.revision || 0) !== site.revision)
          throw new Error('STALE_EDIT: Website changed. Reload before saving.');
        const next = {
          ...site,
          draft: action === 'unpublish' ? site.draft : clean,
          revision: site.revision + 1,
        };
        if (action === 'publish')
          Object.assign(next, {
            published: clone(clean),
            published_revision: next.revision,
            published_at: new Date().toISOString(),
          });
        if (action === 'unpublish')
          Object.assign(next, {
            published: null,
            published_revision: null,
            published_at: null,
          });
        state.kb.site = next;
        writeSample(state);
        return clone(next);
      }
      return unwrap(
        await supabase.rpc('kb_save_website', {
          p_workspace_id: workspace.id,
          p_revision: site.revision,
          p_config: clean,
          p_action: action,
        }),
      );
    },
    async publications(workspace) {
      if (demo)
        return clone(
          sample(workspace.id).publications.map((a) => ({
            ...a,
            category_slug: sampleCategorySlug(a.category),
          })),
        );
      const rows = [];
      for (let start = 0; ; start += 200) {
        const page = unwrap(
          await supabase
            .from('article_publications')
            .select(
              'article_id,title,slug,summary,category,content,author,tags,published_at,updated_at',
            )
            .eq('workspace_id', workspace.id)
            .order('article_id')
            .range(start, start + 199),
        );
        rows.push(
          ...page.map((a) => ({
            ...a,
            id: a.article_id,
            category_slug: sampleCategorySlug(a.category),
          })),
        );
        if (page.length < 200) return rows;
      }
    },
    async analytics(workspace) {
      return demo
        ? clone(sample(workspace.id).kb.metrics)
        : unwrap(
            await supabase.rpc('kb_analytics', {
              p_workspace_id: workspace.id,
            }),
          );
    },
    async domain(workspace) {
      return demo
        ? clone(sample(workspace.id).kb.domain)
        : unwrap(
            await supabase
              .from('kb_domains')
              .select('*')
              .eq('workspace_id', workspace.id)
              .maybeSingle(),
          );
    },
    async requestDomain(workspace, hostname) {
      if (
        hostname &&
        !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)
      )
        throw new Error(
          'Enter a hostname such as help.example.com, without a scheme or path.',
        );
      if (demo) {
        const state = sample(workspace.id);
        state.kb.domain = hostname
          ? {
              hostname,
              status: 'pending',
              verification_token: crypto.randomUUID(),
            }
          : null;
        writeSample(state);
        return clone(state.kb.domain);
      }
      return unwrap(
        await supabase.rpc('kb_request_domain', {
          p_workspace_id: workspace.id,
          p_hostname: hostname,
        }),
      );
    },
  };
}
// Sample/preview category paths are local only. Real paths come from the SQL RPC.
export const sampleCategorySlug = (category) =>
  category
    ? `${slugify(category) || 'category'}-${Array.from(category).reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 0) >>> 0}`
    : 'uncategorized';
export function categoriesOf(articles) {
  const groups = new Map();
  articles.forEach((a) => {
    const slug = a.category_slug || sampleCategorySlug(a.category);
    const group = groups.get(slug) || {
      slug,
      name: a.category || 'Uncategorized',
      count: 0,
    };
    group.count++;
    groups.set(slug, group);
  });
  return [...groups.values()];
}
export function localList(
  articles,
  {
    query = '',
    category = '',
    sort = 'recent',
    limit = 12,
    offset = 0,
    metrics = [],
  } = {},
) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const rank = (a) =>
    words.reduce((n, w) => n + (a.title.toLowerCase().includes(w) ? 10 : 0), 0);
  const score = (a) =>
    metrics
      .filter(
        (m) =>
          m.dimension === a.id &&
          m.kind === (sort === 'helpful' ? 'helpful' : 'view'),
      )
      .reduce((n, m) => n + m.count, 0);
  const rows = articles
    .filter(
      (a) =>
        (!category || a.category_slug === category) &&
        words.every((w) =>
          `${a.title} ${a.summary} ${a.category} ${(a.tags || []).join(' ')} ${sanitize(a.content).replace(/<[^>]*>/g, ' ')}`
            .toLowerCase()
            .includes(w),
        ),
    )
    .filter((a) => !['popular', 'helpful'].includes(sort) || score(a) > 0)
    .sort(
      (a, b) =>
        rank(b) - rank(a) ||
        (['popular', 'helpful'].includes(sort) ? score(b) - score(a) : 0) ||
        new Date(b.published_at) - new Date(a.published_at) ||
        a.id.localeCompare(b.id),
    );
  return { items: rows.slice(offset, offset + limit), total: rows.length };
}
export const kbPublic = {
  async site(slug) {
    if (configured)
      return unwrap(await delivery.rpc('kb_get_site', { p_slug: slug }));
    if (slug !== sampleWorkspace.slug) return null;
    const state = sample(sampleWorkspace.id);
    return state.kb.site?.published
      ? {
          config: clone(state.kb.site.published),
          slug,
          categories: categoriesOf(state.publications),
        }
      : null;
  },
  async list(slug, options = {}) {
    const {
      query = '',
      category = '',
      sort = 'recent',
      limit = 12,
      offset = 0,
    } = options;
    if (configured)
      return unwrap(
        await delivery.rpc('kb_list_articles', {
          p_slug: slug,
          p_query: query,
          p_category: category,
          p_sort: sort,
          p_limit: limit,
          p_offset: offset,
        }),
      );
    if (!(await this.site(slug))) return { items: [], total: 0 };
    const state = sample(sampleWorkspace.id);
    return localList(
      state.publications.map((a) => ({
        ...a,
        category_slug: sampleCategorySlug(a.category),
      })),
      { ...options, metrics: state.kb.metrics },
    );
  },
  async article(slug, articleSlug) {
    if (configured)
      return unwrap(
        await delivery.rpc('kb_get_article', {
          p_slug: slug,
          p_article_slug: articleSlug,
        }),
      );
    if (!(await this.site(slug))) return null;
    const state = sample(sampleWorkspace.id);
    const alias = state.publicSlugs.find((s) => s.slug === articleSlug);
    const a = state.publications.find((a) => a.id === alias?.id);
    return a
      ? withNeighbors(
          { ...a, category_slug: sampleCategorySlug(a.category) },
          state.publications,
        )
      : null;
  },
  async event(slug, kind, articleId = null, query = '') {
    if (!['view', 'helpful', 'unhelpful', 'search'].includes(kind))
      return false;
    if (navigator.doNotTrack === '1') return false;
    let session;
    try {
      session = sessionStorage.getItem('kb-session') || crypto.randomUUID();
      sessionStorage.setItem('kb-session', session);
    } catch {
      return false;
    }
    if (configured)
      return unwrap(
        await delivery.rpc('kb_record_event', {
          p_slug: slug,
          p_session: session,
          p_kind: kind,
          p_article_id: articleId,
          p_query: query,
        }),
      );
    if (!(await this.site(slug))) return false;
    const state = sample(sampleWorkspace.id);
    if (
      kind === 'search'
        ? !query.trim()
        : !state.publications.some((a) => a.id === articleId)
    )
      return false;
    const day = new Date().toISOString().slice(0, 10);
    const dim =
      kind === 'search'
        ? query
            .toLowerCase()
            .slice(0, 100)
            .replace(/\S*@\S*/g, '[redacted]')
            .replace(/[0-9]+/g, '#')
        : articleId;
    const receipt = `${day}:${session}:${['helpful', 'unhelpful'].includes(kind) ? 'vote' : kind}:${dim}`;
    if (state.kb.receipts.includes(receipt)) return false;
    if (kind === 'search' && !localList(state.publications, { query }).total)
      kind = 'empty_search';
    const existing = state.kb.metrics.find(
      (m) => m.day === day && m.kind === kind && m.dimension === dim,
    );
    if (existing) existing.count++;
    else
      state.kb.metrics.push({
        day,
        kind,
        dimension: dim,
        count: 1,
        title: state.publications.find((a) => a.id === articleId)?.title,
      });
    state.kb.receipts.push(receipt);
    state.kb.receipts = state.kb.receipts.slice(-1000);
    writeSample(state);
    return true;
  },
};
export function previewSource(articles, metrics = []) {
  return {
    list: async (_, options) => localList(articles, { ...options, metrics }),
    article: async (_, slug) =>
      withNeighbors(
        articles.find((a) => a.slug === slug),
        articles,
      ),
    event: async () => false,
  };
}
export function readRecent(slug) {
  try {
    return JSON.parse(localStorage.getItem(`kb-recent:${slug}`) || '[]')
      .filter((x) => typeof x === 'string')
      .slice(0, 12);
  } catch {
    return [];
  }
}
export function remember(slug, articleSlug) {
  try {
    localStorage.setItem(
      `kb-recent:${slug}`,
      JSON.stringify(
        [
          articleSlug,
          ...readRecent(slug).filter((s) => s !== articleSlug),
        ].slice(0, 12),
      ),
    );
  } catch {
    /* Reader works without storage. */
  }
}

function withNeighbors(article, articles) {
  if (!article) return null;
  const sorted = [...articles].sort(
    (a, b) =>
      new Date(b.published_at) - new Date(a.published_at) ||
      b.id.localeCompare(a.id),
  );
  const index = sorted.findIndex((a) => a.id === article.id);
  return { ...article, previous: sorted[index - 1], next: sorted[index + 1] };
}

// Pair the first enabled recent/popular sections at their first configured position.
// The stored section order and all other sections remain untouched.
export function homepageRows(sections) {
  const visible = sections.filter((section) => section.enabled);
  const recent = visible.find((section) => section.type === 'recent');
  const popular = visible.find((section) => section.type === 'popular');
  if (!recent || !popular) return visible.map((section) => [section]);
  const pair = visible.filter(
    (section) => section === recent || section === popular,
  );
  return visible.flatMap((section) =>
    section === pair[0] ? [pair] : section === pair[1] ? [] : [[section]],
  );
}
