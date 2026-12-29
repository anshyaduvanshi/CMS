import CategorySettings from './CategorySettingsPanel';
import { websiteBase } from './publicRoutes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { KnowledgeView } from './KnowledgeBase';
import {
  categoriesOf,
  cleanConfig,
  defaultConfig,
  fonts,
  newSection,
  previewSource,
  sectionTypes,
  websiteRepository,
} from './kb';
import kbStyles from './kb.css?inline';
import './website-builder.css';

export function WebsitePreview({ site, api, width = '1200px' }) {
  const [mount, setMount] = useState(null);
  const container = useRef(null);
  const [available, setAvailable] = useState(1200);
  const viewport = parseInt(width) || 1200;
  const scale = Math.min(1, available / viewport);
  useEffect(() => {
    if (!globalThis.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={container} className="wb-frame-container">
      <iframe
        title="Website preview"
        className="wb-frame"
        style={{
          width: viewport,
          height: 720 / scale,
          transform: `scale(${scale})`,
        }}
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        srcDoc={
          '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: data: blob:; media-src https:; font-src \'none\'; form-action \'none\'; base-uri \'none\'"></head><body style="margin:0"><div id="preview"></div></body></html>'
        }
        onLoad={(e) =>
          setMount(e.currentTarget.contentDocument?.getElementById('preview'))
        }
      >
        {mount &&
          createPortal(
            <>
              <style>{kbStyles}</style>
              <KnowledgeView site={site} api={api} preview />
            </>,
            mount,
          )}
      </iframe>
    </div>
  );
}
function Field({ label, value, onChange, type = 'text', ...props }) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value ?? ''}
        onChange={(e) =>
          onChange(type === 'number' ? Number(e.target.value) : e.target.value)
        }
        {...props}
      />
    </label>
  );
}
function LinkFields({ label, links, onChange }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {links.map((l, i) => (
        <div className="wb-link-row" key={i}>
          <Field
            label="Link label"
            value={l.label}
            onChange={(label) =>
              onChange(links.map((v, n) => (n === i ? { ...v, label } : v)))
            }
          />
          <Field
            label="Link URL (https or /path)"
            value={l.url}
            onChange={(url) =>
              onChange(links.map((v, n) => (n === i ? { ...v, url } : v)))
            }
          />
          <button
            className="button"
            onClick={() => onChange(links.filter((_, n) => n !== i))}
          >
            Remove link
          </button>
        </div>
      ))}
      <button
        className="button"
        disabled={links.length >= 10}
        onClick={() => onChange([...links, { label: '', url: '' }])}
      >
        Add link
      </button>
    </fieldset>
  );
}
function Analytics({ rows }) {
  const views = rows.filter((r) => r.kind === 'view');
  const total = (kind) =>
    rows.filter((r) => r.kind === kind).reduce((n, r) => n + r.count, 0);
  function group(data, key) {
    const m = new Map();
    data.forEach((r) => {
      const k = key(r);
      m.set(k, (m.get(k) || 0) + r.count);
    });
    return [...m];
  }
  const tables = [
    ['Most viewed articles', group(views, (r) => r.title || r.dimension)],
    [
      'Most helpful articles',
      group(
        rows.filter((r) => r.kind === 'helpful'),
        (r) => r.title || r.dimension,
      ),
    ],
    [
      'Popular searches',
      group(
        rows.filter((r) => ['search', 'empty_search'].includes(r.kind)),
        (r) => r.dimension,
      ),
    ],
    [
      'Searches with no results',
      group(
        rows.filter((r) => r.kind === 'empty_search'),
        (r) => r.dimension,
      ),
    ],
  ];
  const daily = group(views, (r) => String(r.day).slice(0, 10))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 31);
  const monthly = group(views, (r) => String(r.day).slice(0, 7)).sort((a, b) =>
    b[0].localeCompare(a[0]),
  );
  return (
    <div className="wb-analytics">
      <h2>Knowledge base analytics</h2>
      <p className="muted">
        Up to 400 days of aggregates. No IP addresses or user profiles. Search
        terms are redacted for email addresses and numbers. Browser “Do Not
        Track” is respected.
      </p>
      <div className="stats-grid">
        {[
          ['Total article views', total('view')],
          ['Helpful', total('helpful')],
          ['Not helpful', total('unhelpful')],
        ].map(([name, count]) => (
          <div className="card padded" key={name}>
            <h3>{name}</h3>
            <strong className="stat-number">{count}</strong>
          </div>
        ))}
      </div>
      <div className="wb-report-grid">
        {[
          ...tables.map(([name, items]) => [
            name,
            items.sort((a, b) => b[1] - a[1]).slice(0, 15),
          ]),
          ['Daily views (latest 31 active days)', daily],
          ['Monthly views', monthly],
        ].map(([name, items]) => (
          <section className="card padded" key={name}>
            <h3>{name}</h3>
            {items.length ? (
              <table>
                <thead>
                  <tr>
                    <th scope="col">
                      {name.includes('views')
                        ? 'Period / article'
                        : 'Term / article'}
                    </th>
                    <th scope="col">Count</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(([label, count]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td>{count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>No data collected yet.</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function WebsiteBuilder({
  workspace,
  repo,
  demo,
  onDirtyChange,
}) {
  const service = useMemo(() => websiteRepository(demo), [demo]);
  const [site, setSite] = useState(null);
  const [config, setConfig] = useState(defaultConfig(workspace.name));
  const [articles, setArticles] = useState([]);
  const [cmsCategories, setCmsCategories] = useState([]);
  const [metrics, setMetrics] = useState([]);
  const [domain, setDomain] = useState(null);
  const [hostname, setHostname] = useState('');
  const [selected, setSelected] = useState('branding');
  const [width, setWidth] = useState('1200px');
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState('design');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const drag = useRef(null);
  const [type, setType] = useState('text');
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      service.load(workspace),
      service.publications(workspace),
      service.domain(workspace),
      service.analytics(workspace),
      repo.load(workspace.id),
    ])
      .then(([s, a, d, m, content]) => {
        if (active) {
          setSite(s);
          setConfig(
            cleanConfig({ ...defaultConfig(workspace.name), ...s.draft }),
          );
          setArticles(a);
          setCmsCategories(content.categories);
          setDomain(d);
          setHostname(d?.hostname || '');
          setMetrics(m);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service, workspace.id]);
  const domainDirty = hostname !== (domain?.hostname || '');
  useEffect(() => {
    onDirtyChange?.(dirty || domainDirty);
    return () => onDirtyChange?.(false);
  }, [dirty, domainDirty, onDirtyChange]);
  useEffect(() => {
    const before = (e) => {
      if (dirty || domainDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty, domainDirty]);
  const api = useMemo(
    () => previewSource(articles, metrics),
    [articles, metrics],
  );
  const preview = useMemo(
    () => ({
      config,
      slug: workspace.slug,
      categories: categoriesOf(articles),
    }),
    [config, workspace.slug, articles],
  );
  function update(key, value) {
    setConfig((c) => ({ ...c, [key]: value }));
    setDirty(true);
    setMessage('');
  }
  const section = config.sections.find((s) => s.id === selected);
  const patchSection = (key, value) =>
    update(
      'sections',
      config.sections.map((s) =>
        s.id === selected ? { ...s, [key]: value } : s,
      ),
    );
  async function run(task) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(action) {
    if (
      action === 'unpublish' &&
      !window.confirm(
        'Unpublish this website? Existing headless API publications remain available.',
      )
    )
      return;
    await run(async () => {
      const next = await service.save(workspace, site, config, action);
      setSite(next);
      if (action !== 'unpublish') {
        setConfig(next.draft);
        setDirty(false);
      }
      setMessage(
        action === 'publish'
          ? 'Website published. Article publication status is unchanged.'
          : action === 'unpublish'
            ? 'Website unpublished.'
            : 'Website draft saved. Your live design is unchanged.',
      );
    });
  }
  function move(from, to) {
    if (to < 0 || to >= config.sections.length || from === to) return;
    const sections = [...config.sections];
    sections.splice(to, 0, sections.splice(from, 1)[0]);
    update('sections', sections);
  }
  const publicUrl = new URL(
    websiteBase(workspace.slug, site?.published || config),
    window.location.origin,
  ).href;
  const imageField = (key, label) => (
    <fieldset>
      <legend>{label}</legend>
      <Field
        label={`${label} URL`}
        value={config[key]}
        onChange={(v) => update(key, v)}
      />
      <label className="button">
        Upload {label.toLowerCase()}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file)
              run(async () => {
                const url = await repo.upload(workspace.id, 'cms-public', file);
                update(key, url);
              });
          }}
        />
      </label>
      <small>
        Public image, up to 5 MB. Uploads are public before the website is
        published.
      </small>
    </fieldset>
  );
  if (workspace.role !== 'admin')
    return (
      <div className="card padded">
        Website Builder requires workspace administrator access.
      </div>
    );
  if (loading) return <p role="status">Loading Website Builder…</p>;
  if (!site)
    return (
      <div className="card padded" role="alert">
        {error || 'Website Builder could not load.'}
        <button className="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  return (
    <section className="website-builder">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR COMPANY WEBSITE</span>
          <h1>Website Builder</h1>
          <p className="muted">
            Design your help center. Publish when it is ready.
          </p>
          <span className={`status ${site.published ? 'published' : 'draft'}`}>
            {site.published ? 'Published' : 'Unpublished'}
          </span>{' '}
          <span>
            {dirty
              ? 'Unsaved changes'
              : site.revision !== site.published_revision
                ? 'Saved draft'
                : 'Design is live'}
          </span>
        </div>
        <div className="actions">
          <button
            className="button"
            disabled={busy}
            onClick={() => save('draft')}
          >
            Save Draft
          </button>
          <button className="button" onClick={() => setExpanded(true)}>
            Preview Website
          </button>
          <button
            className="button primary"
            disabled={busy}
            onClick={() => save('publish')}
          >
            Publish Website
          </button>
          {site.published && (
            <button
              className="button"
              disabled={busy}
              onClick={() => save('unpublish')}
            >
              Unpublish Website
            </button>
          )}
        </div>
      </div>
      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <div className="wb-url">
        <code>{publicUrl}</code>
        <button
          className="button"
          onClick={() =>
            run(async () => {
              await navigator.clipboard.writeText(publicUrl);
              setMessage('Public URL copied.');
            })
          }
        >
          Copy Public URL
        </button>
        {site.published && (
          <a
            className="button"
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open Live Website ↗
          </a>
        )}
      </div>
      <div className="tabs">
        {[
          ['design', 'Design'],
          ['analytics', 'Analytics'],
          ['domain', 'Custom Domain'],
        ].map(([value, label]) => (
          <button
            key={value}
            className={tab === value ? 'selected' : ''}
            onClick={() => {
              setTab(value);
              if (value === 'analytics')
                run(async () => setMetrics(await service.analytics(workspace)));
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'analytics' && <Analytics rows={metrics} />}
      {tab === 'domain' && (
        <div className="card padded wb-domain">
          <h2>Custom Domain</h2>
          <p>
            The default public URL works without a custom domain. Verification
            and HTTPS require DNS ownership and Netlify configuration by your
            deployment operator.
          </p>
          <Field
            label="Domain hostname"
            value={hostname}
            onChange={setHostname}
            placeholder="help.example.com"
          />
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const d = await service.requestDomain(
                  workspace,
                  hostname.trim().toLowerCase(),
                );
                setDomain(d);
                setHostname(d?.hostname || '');
                setMessage(
                  d
                    ? 'Domain request saved. DNS verification is pending.'
                    : 'Custom domain removed.',
                );
              })
            }
          >
            Save domain request
          </button>
          <p>
            Status: <strong>{domain?.status || 'Not configured'}</strong>
          </p>
          {domain && (
            <>
              <ol>
                <li>
                  Add <code>{domain.hostname}</code> to your Netlify site's
                  domain aliases.
                </li>
                <li>
                  At your DNS provider, create a CNAME pointing this hostname to
                  the Netlify site hostname shown in Netlify Domain management.
                </li>
                <li>
                  Publish a TXT record at{' '}
                  <code>_cms-verify.{domain.hostname}</code> with value{' '}
                  <code>{domain.verification_token}</code>.
                </li>
                <li>
                  Ask your operator to verify both DNS records, configure host
                  routing, and confirm HTTPS before marking the domain verified.
                  See <code>docs/knowledge-base.md</code>.
                </li>
              </ol>
              <p>
                This application does not claim to verify DNS. Only an operator
                can set verified status in the database.
              </p>
            </>
          )}
          <a
            href="https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/"
            target="_blank"
            rel="noreferrer"
          >
            Netlify DNS instructions ↗
          </a>
        </div>
      )}
      {tab === 'design' && (
        <>
          <div className="wb-preview-controls" aria-label="Preview viewport">
            {[
              ['1200px', 'Desktop'],
              ['768px', 'Tablet'],
              ['390px', 'Mobile'],
            ].map(([value, label]) => (
              <button
                key={label}
                className="button"
                aria-pressed={width === value}
                onClick={() => setWidth(value)}
              >
                {label}
              </button>
            ))}
            <span className="muted">
              Preview uses published articles. External links and feedback are
              disabled here.
            </span>
          </div>
          <div className="wb-layout">
            <aside className="card wb-sections">
              <h2>Website</h2>
              {[
                ['branding', 'Branding & typography'],
                ['header', 'Header & hero'],
                ['categories', 'Category settings'],
                ['footer', 'Footer & SEO'],
                ['css', 'Custom CSS'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={selected === key ? 'wb-selected' : ''}
                  onClick={() => setSelected(key)}
                >
                  {label}
                </button>
              ))}
              <h2>Homepage sections</h2>
              <p className="muted">
                Drag to reorder, or use the arrow buttons.
              </p>
              <ol>
                {config.sections.map((s, i) => (
                  <li
                    key={s.id}
                    draggable
                    onDragStart={() => {
                      drag.current = i;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (drag.current !== null) move(drag.current, i);
                      drag.current = null;
                    }}
                    onDragEnd={() => {
                      drag.current = null;
                    }}
                  >
                    <button
                      className={selected === s.id ? 'wb-selected' : ''}
                      onClick={() => setSelected(s.id)}
                    >
                      {s.enabled ? '●' : '○'}{' '}
                      {s.heading || sectionTypes[s.type]}
                    </button>
                    <div className="wb-section-actions">
                      <button
                        aria-label={`Move ${s.heading} up`}
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      >
                        ↑
                      </button>
                      <button
                        aria-label={`Move ${s.heading} down`}
                        disabled={i === config.sections.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        ↓
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              <label>
                New section
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  {Object.entries(sectionTypes).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="button"
                disabled={config.sections.length >= 30}
                onClick={() => {
                  const s = newSection(type);
                  update('sections', [...config.sections, s]);
                  setSelected(s.id);
                }}
              >
                Add section
              </button>
            </aside>
            <div className="wb-preview-stage">
              <WebsitePreview site={preview} api={api} width={width} />
            </div>
            <aside className="card wb-settings">
              <h2>{section ? sectionTypes[section.type] : 'Customization'}</h2>
              <fieldset disabled={busy} className="wb-fields">
                {selected === 'categories' && (
                  <CategorySettings
                    categories={Array.from(
                      new Map(
                        [...cmsCategories, ...categoriesOf(articles)].map(
                          (c) => [c.name, c],
                        ),
                      ).values(),
                    )}
                    articles={articles}
                    config={config}
                    onChange={(value) => update('categorySettings', value)}
                  />
                )}
                {selected === 'branding' && (
                  <>
                    <label>
                      Website type
                      <select
                        value={config.siteType}
                        onChange={(e) => update('siteType', e.target.value)}
                      >
                        <option value="knowledge-base">
                          Knowledge Base (/knowledge-base)
                        </option>
                        <option value="blog">Blog (/blog)</option>
                      </select>
                    </label>
                    <label>
                      Desktop grid columns
                      <select
                        value={config.gridColumns}
                        onChange={(e) =>
                          update('gridColumns', Number(e.target.value))
                        }
                      >
                        <option value={2}>2 columns</option>
                        <option value={3}>3 columns</option>
                        <option value={4}>4 columns</option>
                      </select>
                    </label>
                    <label>
                      Card size
                      <select
                        value={config.cardSize}
                        onChange={(e) => update('cardSize', e.target.value)}
                      >
                        <option value="compact">Compact</option>
                        <option value="comfortable">Comfortable</option>
                        <option value="large">Large</option>
                      </select>
                    </label>
                    <small>
                      Category grids use two columns on tablets and one on
                      phones. Recent and popular sections share a row on desktop
                      when both are enabled.
                    </small>
                    <label>
                      Website layout
                      <select
                        value={config.layout}
                        onChange={(e) => update('layout', e.target.value)}
                      >
                        <option value="help-center">
                          ZapBills Help Center
                        </option>
                        <option value="standard">
                          Standard (use theme colors)
                        </option>
                      </select>
                    </label>
                    <Field
                      label="Contact support URL"
                      value={config.supportUrl}
                      onChange={(v) => update('supportUrl', v)}
                    />
                    <Field
                      label="Website name"
                      value={config.name}
                      maxLength={100}
                      onChange={(v) => update('name', v)}
                    />
                    <Field
                      label="Website description"
                      value={config.description}
                      maxLength={500}
                      onChange={(v) => update('description', v)}
                    />
                    {imageField('logo', 'Logo')}
                    {imageField('favicon', 'Favicon')}
                    <Field
                      label="Primary color"
                      type="color"
                      value={config.primary}
                      onChange={(v) => update('primary', v)}
                    />
                    <Field
                      label="Secondary color"
                      type="color"
                      value={config.secondary}
                      onChange={(v) => update('secondary', v)}
                    />
                    <label>
                      Font family
                      <select
                        value={config.font}
                        onChange={(e) => update('font', e.target.value)}
                      >
                        {fonts.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Base font size"
                      type="number"
                      min={14}
                      max={22}
                      value={config.fontSize}
                      onChange={(v) => update('fontSize', v)}
                    />
                    <label>
                      Theme
                      <select
                        value={config.theme}
                        onChange={(e) => update('theme', e.target.value)}
                      >
                        <option value="light">Light</option>
                        <option value="dark">Dark</option>
                      </select>
                    </label>
                  </>
                )}
                {selected === 'header' && (
                  <>
                    <Field
                      label="Homepage heading"
                      value={config.heading}
                      onChange={(v) => update('heading', v)}
                    />
                    <Field
                      label="Homepage subtitle"
                      value={config.subtitle}
                      onChange={(v) => update('subtitle', v)}
                    />
                    <Field
                      label="Search placeholder"
                      value={config.searchPlaceholder}
                      onChange={(v) => update('searchPlaceholder', v)}
                    />
                    <Field
                      label="Hero background color"
                      type="color"
                      value={config.heroColor}
                      onChange={(v) => update('heroColor', v)}
                    />
                    {imageField('heroImage', 'Hero image')}
                    <LinkFields
                      label="Header links"
                      links={config.navigation}
                      onChange={(v) => update('navigation', v)}
                    />
                  </>
                )}
                {selected === 'footer' && (
                  <>
                    <label>
                      Footer content
                      <textarea
                        value={config.footer}
                        onChange={(e) => update('footer', e.target.value)}
                      />
                    </label>
                    <LinkFields
                      label="Footer links"
                      links={config.footerLinks}
                      onChange={(v) => update('footerLinks', v)}
                    />
                    <Field
                      label="SEO title"
                      value={config.seoTitle}
                      maxLength={200}
                      onChange={(v) => update('seoTitle', v)}
                    />
                    <label>
                      Meta description
                      <textarea
                        value={config.seoDescription}
                        maxLength={500}
                        onChange={(e) =>
                          update('seoDescription', e.target.value)
                        }
                      />
                    </label>
                  </>
                )}
                {selected === 'css' && (
                  <>
                    <label>
                      Custom CSS
                      <textarea
                        rows={16}
                        value={config.css}
                        maxLength={10000}
                        placeholder=".kb-card { border-radius: 16px; }"
                        onChange={(e) => update('css', e.target.value)}
                      />
                    </label>
                    <p>
                      Target classes such as .kb-card, .kb-header and .kb-hero.
                      Imports, URLs, escapes and HTML are not allowed. Preview
                      CSS is isolated from the CMS.
                    </p>
                    {config.css && !cleanConfig(config).css && (
                      <p role="alert">
                        This CSS contains unsupported syntax and cannot be
                        saved.
                      </p>
                    )}
                  </>
                )}
                {section && (
                  <>
                    <label className="wb-checkbox">
                      <input
                        type="checkbox"
                        checked={section.enabled}
                        onChange={(e) =>
                          patchSection('enabled', e.target.checked)
                        }
                      />
                      Enabled
                    </label>
                    <Field
                      label={
                        section.type === 'hero'
                          ? 'Section name (builder only)'
                          : 'Section heading'
                      }
                      value={section.heading}
                      onChange={(v) => patchSection('heading', v)}
                    />
                    {!['hero', 'text', 'cta'].includes(section.type) && (
                      <Field
                        label="Number of items"
                        type="number"
                        min={1}
                        max={24}
                        value={section.limit}
                        onChange={(v) => patchSection('limit', v)}
                      />
                    )}
                    {['text', 'cta'].includes(section.type) && (
                      <label>
                        Text
                        <textarea
                          rows={6}
                          value={section.text}
                          onChange={(e) => patchSection('text', e.target.value)}
                        />
                      </label>
                    )}
                    {section.type === 'cta' && (
                      <>
                        <Field
                          label="Button label"
                          value={section.label}
                          onChange={(v) => patchSection('label', v)}
                        />
                        <Field
                          label="Button URL"
                          value={section.url}
                          onChange={(v) => patchSection('url', v)}
                        />
                      </>
                    )}
                    {section.type === 'hero' && (
                      <button
                        className="button"
                        onClick={() => setSelected('header')}
                      >
                        Edit hero content
                      </button>
                    )}
                    {section.type === 'featured' && (
                      <fieldset>
                        <legend>Select published articles</legend>
                        {articles.map((a) => (
                          <label className="wb-checkbox" key={a.id}>
                            <input
                              type="checkbox"
                              checked={section.articles.includes(a.slug)}
                              onChange={(e) =>
                                patchSection(
                                  'articles',
                                  e.target.checked
                                    ? [...section.articles, a.slug]
                                    : section.articles.filter(
                                        (s) => s !== a.slug,
                                      ),
                                )
                              }
                            />
                            {a.title}
                          </label>
                        ))}
                        {!articles.length && (
                          <p>Publish an article to feature it here.</p>
                        )}
                      </fieldset>
                    )}
                    <button
                      className="button danger"
                      onClick={() => {
                        update(
                          'sections',
                          config.sections.filter((s) => s.id !== selected),
                        );
                        setSelected('branding');
                      }}
                    >
                      Remove section
                    </button>
                  </>
                )}
              </fieldset>
            </aside>
          </div>
        </>
      )}
      {expanded && (
        <div className="modal-backdrop wb-preview-modal">
          <div
            className="wb-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Website preview"
          >
            <div className="wb-preview-controls">
              <strong>Draft website preview</strong>
              <button
                className="button"
                autoFocus
                onClick={() => setExpanded(false)}
              >
                Close preview
              </button>
            </div>
            <WebsitePreview site={preview} api={api} width={width} />
          </div>
        </div>
      )}
    </section>
  );
}
