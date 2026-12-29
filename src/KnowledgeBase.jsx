import {
  websiteBase,
  publicWorkspaceSlug,
  isCleanPublicPath,
  normalizePublicPath,
} from './publicRoutes';
import { ArrowRight } from 'lucide-react';
import CategoryIcon from './CategoryIcon';
import { presentedCategories, loadCategoryArticles } from './categorySettings';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  cleanConfig,
  kbPublic,
  readRecent,
  remember,
  homepageRows,
} from './kb';
import { configured, delivery } from './data';
import { sanitize } from './content';
import './kb.css';

export function Highlight({ text = '', query = '' }) {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return text;
  const regex = new RegExp(`(${words.join('|')})`, 'gi');
  return String(text)
    .split(regex)
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
function useRequest(load, deps) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    let active = true;
    setState({ loading: true, data: null, error: '' });
    Promise.resolve()
      .then(load)
      .then((data) => {
        if (active) setState({ loading: false, data, error: '' });
      })
      .catch((e) => {
        if (active) setState({ loading: false, data: null, error: e.message });
      });
    return () => {
      active = false;
    };
  }, deps); // Each caller supplies the inputs used by its request.
  return state;
}
function RequestState({ state }) {
  return state.loading ? (
    <p role="status">Loading…</p>
  ) : state.error ? (
    <p role="alert">
      We could not load this content. {state.error}{' '}
      <button onClick={() => window.location.reload()}>Try again</button>
    </p>
  ) : null;
}
function Cards({ items, base, query = '' }) {
  return (
    <div className="kb-cards">
      {items.map((a) => (
        <a className="kb-card" key={a.id} href={`${base}/article/${a.slug}`}>
          <small>{a.category || 'Guide'}</small>
          <h3>
            <Highlight text={a.title} query={query} />
          </h3>
          <p>
            <Highlight text={a.summary} query={query} />
          </p>
          <span>Read article →</span>
        </a>
      ))}
    </div>
  );
}
function SearchBox({ slug, api, base, placeholder, onSearch }) {
  const inputId = useId();
  const [value, setValue] = useState('');
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(value.trim().slice(0, 100)), 250);
    return () => clearTimeout(timer);
  }, [value]);
  const result = useRequest(
    () =>
      query.length >= 2 ? api.list(slug, { query, limit: 5 }) : { items: [] },
    [api, slug, query],
  );
  return (
    <form
      className="kb-search"
      onFocus={() => setFocus(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) {
          setFocus(false);
          onSearch(value.trim().slice(0, 100));
        }
      }}
    >
      <label className="kb-sr" htmlFor={inputId}>
        Search knowledge base
      </label>
      <input
        id={inputId}
        type="search"
        maxLength={100}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setFocus(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setFocus(false);
        }}
        autoComplete="off"
      />
      <button type="submit">Search</button>
      {focus && query.length >= 2 && (
        <div className="kb-suggestions">
          <RequestState state={result} />
          {result.data?.items.map((a) => (
            <a
              href={`${base}/article/${a.slug}`}
              key={a.id}
              onClick={() => setFocus(false)}
            >
              <Highlight text={a.title} query={query} />
            </a>
          ))}
          {result.data?.items.length === 0 && (
            <p>No matching articles. Try different words.</p>
          )}
        </div>
      )}
    </form>
  );
}
function Section({ section, site, api, base, preview, onSearch }) {
  const { config: c, slug, categories } = site;
  const result = useRequest(async () => {
    if (['hero', 'categories', 'text', 'cta'].includes(section.type)) return [];
    if (section.type === 'featured' || section.type === 'viewed') {
      const slugs =
        section.type === 'featured'
          ? section.articles
          : preview
            ? []
            : readRecent(slug);
      return (
        await Promise.all(
          slugs.slice(0, section.limit).map((s) => api.article(slug, s)),
        )
      ).filter(Boolean);
    }
    return (await api.list(slug, { sort: section.type, limit: section.limit }))
      .items;
  }, [
    api,
    slug,
    section.type,
    section.limit,
    JSON.stringify(section.articles),
    preview,
  ]);
  if (section.type === 'hero')
    return (
      <section
        className="kb-hero"
        style={{
          backgroundColor: c.heroColor,
          backgroundImage: c.heroImage
            ? `linear-gradient(#00000018,#00000018),url("${c.heroImage}")`
            : undefined,
        }}
      >
        <h1>{c.heading}</h1>
        <p>{c.subtitle}</p>
        <SearchBox
          slug={slug}
          api={api}
          base={base}
          placeholder={c.searchPlaceholder}
          onSearch={onSearch}
        />
      </section>
    );
  return (
    <section className={`kb-section kb-section-${section.type}`}>
      <h2>{section.heading}</h2>
      {section.type === 'categories' ? (
        <div className="kb-cards">
          {categories.slice(0, section.limit).map((cat) => (
            <a
              className="kb-card"
              href={`${base}/category/${cat.slug}`}
              key={cat.slug}
            >
              <span className="kb-folder kb-category-icon">
                <CategoryIcon name={cat.icon} />
              </span>
              <h3>{cat.displayTitle}</h3>
              {cat.description && <p>{cat.description}</p>}
              <span className="kb-category-action">
                {cat.actionText}
                <ArrowRight size={18} aria-hidden="true" />
              </span>
            </a>
          ))}
          {!categories.length && <p>No published categories yet.</p>}
        </div>
      ) : section.type === 'text' ? (
        <p className="kb-text">{section.text}</p>
      ) : section.type === 'cta' ? (
        <div className="kb-cta">
          <p>{section.text}</p>
          {section.url && (
            <a className="kb-button" href={section.url}>
              {section.label}
            </a>
          )}
        </div>
      ) : (
        <>
          <RequestState state={result} />
          {result.data && <Cards items={result.data} base={base} />}
          {result.data?.length === 0 && (
            <p className="kb-muted">
              {section.type === 'viewed'
                ? 'Articles you visit will appear here.'
                : section.type === 'featured'
                  ? 'No featured articles selected yet.'
                  : 'No published articles yet.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function Listing({ site, api, base, category, query, page, navigate }) {
  const result = useRequest(
    () => api.list(site.slug, { query, category, offset: page * 12 }),
    [api, site.slug, query, category, page],
  );
  useEffect(() => {
    if (query && page === 0 && result.data)
      api.event(site.slug, 'search', null, query).catch(() => {});
  }, [api, site.slug, query, page, result.data]);
  const cat = site.categories.find((c) => c.slug === category);
  if (category && !cat) return <NotFound base={base} />;
  const path = category
    ? `${base}/category/${category}`
    : `${base}/search?q=${encodeURIComponent(query)}`;
  return (
    <section className="kb-section">
      <h1>{category ? cat.name : `Search results for “${query}”`}</h1>
      <RequestState state={result} />
      {result.data && (
        <>
          <p className="kb-muted">{result.data.total} articles</p>
          <Cards items={result.data.items} base={base} query={query} />
          {!result.data.total && (
            <p>
              No articles found. Try a shorter search or browse the categories.
            </p>
          )}
          <div className="kb-pagination">
            <button
              disabled={!page}
              onClick={() =>
                navigate(`${path}${category ? '?' : '&'}page=${page - 1}`)
              }
            >
              Previous page
            </button>
            <span>Page {page + 1}</span>
            <button
              disabled={(page + 1) * 12 >= result.data.total}
              onClick={() =>
                navigate(`${path}${category ? '?' : '&'}page=${page + 1}`)
              }
            >
              Next page
            </button>
          </div>
        </>
      )}
    </section>
  );
}
function FaqAnswer({ item, site, api }) {
  const [open, setOpen] = useState(false);
  const answer = useRequest(
    () => (open ? api.article(site.slug, item.slug) : null),
    [api, site.slug, item.slug, open],
  );
  return (
    <details
      className="kb-faq-item"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{item.title}</summary>
      {open && (
        <div className="kb-faq-answer">
          <RequestState state={answer} />
          {answer.data && (
            <div
              className="kb-prose"
              dangerouslySetInnerHTML={{
                __html: sanitize(answer.data.content),
              }}
            />
          )}
          {!answer.loading && !answer.error && !answer.data && (
            <p>This answer is no longer published.</p>
          )}
        </div>
      )}
    </details>
  );
}
function CategoryPage({ site, api, base, categorySlug, page, navigate }) {
  const category = site.categories.find((c) => c.slug === categorySlug);
  const result = useRequest(
    () =>
      category
        ? loadCategoryArticles(
            api,
            site.slug,
            category.slug,
            category.articleOrder,
          )
        : [],
    [api, site.slug, categorySlug, JSON.stringify(category?.articleOrder)],
  );
  if (!category) return <NotFound base={base} />;
  const items = result.data || [];
  return (
    <section className="kb-section kb-category-page">
      <nav className="kb-breadcrumb" aria-label="Breadcrumb">
        <a href={base}>Home</a>
        <span>/</span>
        <span>{category.displayTitle}</span>
      </nav>
      <div className="kb-category-heading">
        <span className="kb-folder kb-category-icon">
          <CategoryIcon name={category.icon} />
        </span>
        <div>
          <h1>{category.displayTitle}</h1>
          {category.description && <p>{category.description}</p>}
        </div>
      </div>
      <RequestState state={result} />
      {category.layout === 'steps' ? (
        <ol className="kb-steps">
          {items.map((a, index) => (
            <li key={a.id}>
              <a className="kb-step-card" href={`${base}/article/${a.slug}`}>
                <span
                  className="kb-step-number"
                  aria-label={`Step ${index + 1}`}
                >
                  {index + 1}
                </span>
                <span className="kb-step-copy">
                  <strong>{a.title}</strong>
                  {a.summary && <span>{a.summary}</span>}
                </span>
                <ArrowRight size={22} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ol>
      ) : category.layout === 'faq' ? (
        <div className="kb-faq">
          {items.map((a) => (
            <FaqAnswer key={a.id} item={a} site={site} api={api} />
          ))}
        </div>
      ) : (
        <>
          <Cards items={items.slice(page * 12, page * 12 + 12)} base={base} />
          {items.length > 12 && (
            <nav className="kb-pagination" aria-label="Category pages">
              <button
                disabled={!page}
                onClick={() =>
                  navigate(`${base}/category/${categorySlug}?page=${page - 1}`)
                }
              >
                Previous page
              </button>
              <span>Page {page + 1}</span>
              <button
                disabled={(page + 1) * 12 >= items.length}
                onClick={() =>
                  navigate(`${base}/category/${categorySlug}?page=${page + 1}`)
                }
              >
                Next page
              </button>
            </nav>
          )}
        </>
      )}
      {!result.loading && !result.error && !items.length && (
        <p>No published articles in this category yet.</p>
      )}
    </section>
  );
}
export function articleDocument(content) {
  const doc = new DOMParser().parseFromString(sanitize(content), 'text/html');
  const headings = [...doc.querySelectorAll('h1,h2,h3,h4')].map((h, i) => {
    h.id = `section-${i + 1}`;
    return { id: h.id, text: h.textContent };
  });
  return { html: doc.body.innerHTML, headings };
}
function Article({ site, api, base, articleSlug, preview }) {
  const result = useRequest(
    () => api.article(site.slug, articleSlug),
    [api, site.slug, articleSlug],
  );
  const [feedback, setFeedback] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const a = result.data;
  const category = site.categories.find((c) => c.slug === a?.category_slug);
  const steps = useRequest(
    () =>
      a && category?.layout === 'steps'
        ? loadCategoryArticles(
            api,
            site.slug,
            category.slug,
            category.articleOrder,
          )
        : [],
    [
      api,
      site.slug,
      a?.id,
      category?.layout,
      JSON.stringify(category?.articleOrder),
    ],
  );
  const stepIndex = steps.data?.findIndex((item) => item.id === a?.id) ?? -1;
  const previous =
    category?.layout === 'steps' ? steps.data?.[stepIndex - 1] : a?.previous;
  const next =
    category?.layout === 'steps'
      ? stepIndex >= 0
        ? steps.data?.[stepIndex + 1]
        : null
      : a?.next;

  useEffect(() => {
    if (!a || preview) return;
    const oldTitle = window.document.title;
    const meta = window.document.querySelector('meta[name=description]');
    const oldDescription = meta?.content;
    window.document.title = `${a.title} | ${site.config.name}`;
    if (meta) meta.content = a.summary || site.config.description;
    return () => {
      window.document.title = oldTitle;
      if (meta) meta.content = oldDescription;
    };
  }, [a, preview, site.config.name, site.config.description]);
  const document = useMemo(
    () => articleDocument(a?.content || ''),
    [a?.content],
  );
  const related = useRequest(
    () =>
      a
        ? api.list(site.slug, { category: a.category_slug, limit: 5 })
        : { items: [] },
    [api, site.slug, a?.id],
  );
  useEffect(() => {
    setFeedback('');
    setMessage('');
    if (a && !preview) {
      remember(site.slug, a.slug);
      api.event(site.slug, 'view', a.id).catch(() => {});
    }
  }, [api, site.slug, a?.id, preview]);
  if (result.loading || result.error)
    return (
      <div className="kb-section">
        <RequestState state={result} />
      </div>
    );
  if (!a) return <NotFound base={base} />;
  return (
    <div className="kb-article-layout">
      <article className="kb-article">
        <nav className="kb-breadcrumb" aria-label="Breadcrumb">
          <a href={base}>Home</a>
          <span>/</span>
          <a href={`${base}/category/${a.category_slug}`}>
            {site.categories.find((c) => c.slug === a.category_slug)
              ?.displayTitle ||
              a.category ||
              'Uncategorized'}
          </a>
          <span>/</span>
          <span>{a.title}</span>
        </nav>
        <h1>{a.title}</h1>
        <p className="kb-summary">{a.summary}</p>
        <div className="kb-byline">
          {a.author} · Updated {new Date(a.updated_at).toLocaleDateString()}
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  new URL(`${base}/article/${a.slug}`, window.location.origin)
                    .href,
                );
                setMessage('Article link copied.');
              } catch {
                setMessage(
                  'Copy the article URL from your browser address bar.',
                );
              }
            }}
          >
            Copy article link
          </button>
        </div>
        {a.tags?.length > 0 && (
          <div className="kb-tags">
            {a.tags.map((t, i) => (
              <span key={`${t}-${i}`}>{t}</span>
            ))}
          </div>
        )}
        <div
          className="kb-prose"
          dangerouslySetInnerHTML={{ __html: document.html }}
        />
        <div className="kb-feedback">
          <strong>Was this article helpful?</strong>
          {['helpful', 'unhelpful'].map((kind) => (
            <button
              key={kind}
              disabled={sending || Boolean(feedback) || preview}
              onClick={async () => {
                setSending(true);
                try {
                  const saved = await api.event(site.slug, kind, a.id);
                  setFeedback(
                    saved
                      ? 'Thanks for your feedback.'
                      : 'Feedback was not recorded. You may have already voted today or the collection limit was reached.',
                  );
                } catch {
                  setMessage('Feedback could not be saved. Please try again.');
                } finally {
                  setSending(false);
                }
              }}
            >
              {kind === 'helpful' ? 'Helpful' : 'Not helpful'}
            </button>
          ))}
          <p role="status">{feedback}</p>
        </div>
        {message && <p role="status">{message}</p>}
        {category?.layout === 'steps' && <RequestState state={steps} />}
        <nav className="kb-pagination" aria-label="Article navigation">
          {previous && (
            <a href={`${base}/article/${previous.slug}`}>
              ←{' '}
              {category?.layout === 'steps'
                ? `Previous step: ${previous.title}`
                : previous.title}
            </a>
          )}
          {next && (
            <a href={`${base}/article/${next.slug}`}>
              {category?.layout === 'steps'
                ? `Next step: ${next.title}`
                : next.title}{' '}
              →
            </a>
          )}
        </nav>
        <h2>Related articles</h2>
        <RequestState state={related} />
        {related.data && (
          <Cards
            base={base}
            items={related.data.items
              .filter((item) => item.id !== a.id)
              .slice(0, 3)}
          />
        )}
      </article>
      <aside className="kb-toc">
        <strong>On this page</strong>
        {document.headings.map((h) => (
          <a href={`#${h.id}`} key={h.id}>
            {h.text}
          </a>
        ))}
      </aside>
    </div>
  );
}
function NotFound({ base }) {
  return (
    <section className="kb-section kb-not-found">
      <span>404</span>
      <h1>This page is unavailable</h1>
      <p>It may have moved or is no longer published.</p>
      <a className="kb-button" href={base}>
        Go to the knowledge base
      </a>
    </section>
  );
}

export function KnowledgeView({
  site: raw,
  api = kbPublic,
  preview = false,
  initialPath,
  onNavigate,
  basePath,
}) {
  const site = useMemo(
    () => ({
      ...raw,
      config: cleanConfig(raw.config),
      categories: presentedCategories(raw.categories, raw.config),
    }),
    [raw],
  );
  const base = basePath ?? websiteBase(site.slug, site.config);
  const [path, setPath] = useState(initialPath || base);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (initialPath) setPath(initialPath);
  }, [initialPath]);
  const navigate = (next) => {
    setPath(next);
    setMenu(false);
    onNavigate?.(next);
  };
  const url = new URL(
    basePath ? path : normalizePublicPath(path, site.slug, site.config),
    'https://preview.invalid',
  );
  const rest = url.pathname.slice(base.length).split('/').filter(Boolean);
  const [kind, identifier] = rest;
  const c = site.config;
  function linkClick(e) {
    const anchor = e.target.closest('a');
    if (
      !anchor ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    )
      return;
    const href = anchor.getAttribute('href');
    if (href?.startsWith('#')) return;
    if (
      href === base ||
      href?.startsWith(base + '/') ||
      href?.startsWith(base + '?')
    ) {
      e.preventDefault();
      navigate(href);
    } else if (preview) {
      e.preventDefault();
    }
  }
  return (
    <div
      className={`kb-root kb-${c.theme} kb-layout-${c.layout} kb-card-size-${c.cardSize}`}
      style={{
        '--kb-primary': c.primary,
        '--kb-grid-columns': c.gridColumns,
        '--kb-secondary': c.secondary,
        fontFamily: c.font,
        fontSize: c.fontSize,
      }}
      onClick={linkClick}
    >
      <style>{c.css}</style>
      <a className="kb-skip" href="#kb-main">
        Skip to content
      </a>
      <header className="kb-header">
        <a className="kb-brand" href={base}>
          {c.logo && <img src={c.logo} alt="" />}
          <strong>{c.name}</strong>
          <span className="kb-brand-label">
            {c.siteType === 'blog' ? 'Blog' : 'Help Center'}
          </span>
        </a>
        <nav aria-label="Header navigation">
          {c.supportUrl && <a href={c.supportUrl}>Contact Support</a>}
          {c.navigation.map((l, i) => (
            <a href={l.url} key={i}>
              {l.label}
            </a>
          ))}
        </nav>
        <button
          className="kb-menu-button"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
        >
          Browse
        </button>
      </header>
      <div className={`kb-shell ${kind ? 'kb-inner-page' : ''}`}>
        {(kind || menu) && (
          <aside className={`kb-sidebar ${menu ? 'kb-open' : ''}`}>
            <a href={base}>Knowledge base home</a>
            <h2>Browse topics</h2>
            {site.categories.map((cat) => (
              <a href={`${base}/category/${cat.slug}`} key={cat.slug}>
                {cat.displayTitle}
              </a>
            ))}
          </aside>
        )}
        <main id="kb-main">
          {kind && (
            <div className="kb-inner-search">
              <SearchBox
                slug={site.slug}
                api={api}
                base={base}
                placeholder={c.searchPlaceholder}
                onSearch={(q) =>
                  navigate(`${base}/search?q=${encodeURIComponent(q)}`)
                }
              />
            </div>
          )}
          {!kind ? (
            <>
              {homepageRows(c.sections).map((row) => (
                <div
                  key={row[0].id}
                  className={
                    row.length === 2 ? 'kb-section-pair' : 'kb-home-row'
                  }
                >
                  {row.map((s) => (
                    <Section
                      key={s.id}
                      section={s}
                      site={site}
                      api={api}
                      base={base}
                      preview={preview}
                      onSearch={(q) =>
                        navigate(`${base}/search?q=${encodeURIComponent(q)}`)
                      }
                    />
                  ))}
                </div>
              ))}
              {!c.sections.some((s) => s.enabled) && (
                <section className="kb-section">
                  <h1>{c.name}</h1>
                  <p>{c.description}</p>
                </section>
              )}
            </>
          ) : rest.length > 2 ? (
            <NotFound base={base} />
          ) : kind === 'article' && identifier ? (
            <Article
              key={identifier}
              site={site}
              api={api}
              base={base}
              articleSlug={identifier}
              preview={preview}
            />
          ) : kind === 'category' && identifier ? (
            <CategoryPage
              key={identifier}
              site={site}
              api={api}
              base={base}
              categorySlug={identifier}
              page={Math.min(
                8333,
                Math.max(0, parseInt(url.searchParams.get('page')) || 0),
              )}
              navigate={navigate}
            />
          ) : kind === 'search' && !identifier ? (
            <Listing
              site={site}
              api={api}
              base={base}
              query={(url.searchParams.get('q') || '').slice(0, 100)}
              page={Math.min(
                8333,
                Math.max(0, parseInt(url.searchParams.get('page')) || 0),
              )}
              navigate={navigate}
            />
          ) : (
            <NotFound base={base} />
          )}
        </main>
      </div>
      <footer className="kb-footer">
        <div>
          <strong>
            {c.layout === 'help-center' ? 'Still need help?' : c.name}
          </strong>
          <p>
            {c.layout === 'help-center'
              ? 'Contact our support team.'
              : c.description}
          </p>
          <p>{c.footer}</p>
        </div>
        <nav aria-label="Footer navigation">
          {c.supportUrl && (
            <a className="kb-button" href={c.supportUrl}>
              Contact Support
            </a>
          )}
          {c.footerLinks.map((l, i) => (
            <a href={l.url} key={i}>
              {l.label}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
export default function KnowledgeBase({ domain = false }) {
  const [path, setPath] = useState(
    window.location.pathname + window.location.search + window.location.hash,
  );
  const [resolved, setResolved] = useState(null);
  const [resolveError, setResolveError] = useState('');
  useEffect(() => {
    if (domain && configured)
      delivery
        .rpc('kb_resolve_domain', { p_hostname: window.location.hostname })
        .then(({ data, error }) => {
          if (error) setResolveError(error.message);
          else if (data) {
            setResolved(data);
            setPath(
              `/kb/${data}${window.location.pathname === '/' ? '' : window.location.pathname}${window.location.search}`,
            );
          } else
            setResolveError('No published website is assigned to this domain.');
        });
  }, [domain]);
  const slug = domain
    ? resolved
    : isCleanPublicPath(new URL(path, window.location.origin).pathname)
      ? publicWorkspaceSlug
      : new URL(path, window.location.origin).pathname.split('/')[2];
  const state = useRequest(() => (slug ? kbPublic.site(slug) : null), [slug]);
  useEffect(() => {
    const listener = () =>
      setPath(
        domain
          ? `/kb/${resolved}${window.location.pathname === '/' ? '' : window.location.pathname}${window.location.search}`
          : window.location.pathname +
              window.location.search +
              window.location.hash,
      );
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  }, [domain, resolved]);
  useEffect(() => {
    if (domain || !state.data) return;
    const next = normalizePublicPath(path, slug, state.data.config);
    if (next !== path) {
      window.history.replaceState({}, '', next);
      setPath(next);
    }
  }, [domain, state.data, slug, path]);
  useEffect(() => {
    if (!state.data) return;
    const config = cleanConfig(state.data.config);
    const oldTitle = document.title;
    document.title = config.seoTitle || config.name;
    let meta = document.querySelector('meta[name=description]');
    const existing = Boolean(meta);
    const previous = meta?.content;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'description';
      document.head.append(meta);
    }
    meta.content = config.seoDescription || config.description;
    let icon;
    if (config.favicon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      icon.href = config.favicon;
      document.head.append(icon);
    }
    return () => {
      document.title = oldTitle;
      if (existing) meta.content = previous;
      else meta.remove();
      icon?.remove();
    };
  }, [state.data]);
  if (domain && !resolved && !resolveError)
    return (
      <div className="kb-root kb-section" role="status">
        Loading website…
      </div>
    );
  if (resolveError)
    return (
      <div className="kb-root kb-section" role="alert">
        {resolveError}
      </div>
    );
  if (state.loading || state.error)
    return (
      <div className="kb-root kb-section">
        <RequestState state={state} />
      </div>
    );
  if (!state.data)
    return (
      <div className="kb-root kb-section">
        <h1>Knowledge base unavailable</h1>
        <p>This website has not been published or could not be found.</p>
      </div>
    );
  return (
    <KnowledgeView
      site={state.data}
      basePath={domain ? `/kb/${resolved}` : undefined}
      initialPath={path}
      onNavigate={(next) => {
        const actual = domain
          ? next.replace(`/kb/${resolved}`, '') || '/'
          : next;
        window.history.pushState({}, '', actual);
        setPath(next);
        window.scrollTo?.(0, 0);
      }}
    />
  );
}
