import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  BookOpen,
  LayoutDashboard,
  Files,
  FolderOpen,
  Image,
  Blocks,
  Code2,
  Settings,
  Plus,
  Search,
  ExternalLink,
  LogOut,
  ChevronRight,
  FileText,
  Globe,
  Pencil,
  Trash2,
  X,
  Upload,
  Lock,
  PanelLeftClose,
  Copy,
} from 'lucide-react';
import { configurationError, configured, repository, supabase } from './data';
import { newArticle } from './content';
import { Login, ResetPassword } from './Auth';
const ArticleEditor = lazy(() => import('./Editor'));
const WebsiteBuilder = lazy(() => import('./WebsiteBuilder'));
const KnowledgeBase = lazy(() => import('./KnowledgeBase'));
const PublicSite = lazy(() => import('./PublicSite'));
const TemplatesPage = lazy(() => import('./Templates'));
const TemplateChooser = lazy(() =>
  import('./Templates').then((module) => ({ default: module.TemplateChooser })),
);
function templateDraft(workspaceId, template = {}) {
  return {
    ...newArticle(workspaceId),
    id: template.id,
    revision: template.revision,
    title: template.name || '',
    summary: template.description || '',
    content: template.content || '<p></p>',
    kind: 'template',
  };
}

const navigation = [
  ['Overview', LayoutDashboard],
  ['Articles', Files],
  ['Categories', FolderOpen],
  ['Media', Image],
  ['Templates', Blocks],
  ['Website Builder', Globe],
  ['API & delivery', Code2],
  ['Settings', Settings],
];
const date = (value) =>
  new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
function Status({ status }) {
  return (
    <span className={`status ${status}`}>
      <span />
      {status === 'published' ? 'Published' : 'Draft'}
    </span>
  );
}
function MediaLibrary({ repo, workspace, run, busy }) {
  const [bucket, setBucket] = useState('cms-public');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setItems(await repo.media(workspace.id, bucket));
  }, [repo, workspace.id, bucket]);
  useEffect(() => {
    let active = true;
    setItems([]);
    setLoading(true);
    repo
      .media(workspace.id, bucket)
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((e) => {
        if (active) run(() => Promise.reject(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repo, workspace.id, bucket, run]);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR ASSET LIBRARY</span>
          <h1>Media</h1>
          <p className="muted">
            Screenshots, illustrations and images for your next story.
          </p>
        </div>
        <label
          className={`button primary upload-label ${busy ? 'disabled' : ''}`}
        >
          <Upload size={16} />
          {busy ? 'Uploading…' : 'Upload image'}
          <input
            aria-label="Upload image"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files[0];
              e.target.value = '';
              if (file)
                run(async () => {
                  await repo.upload(workspace.id, bucket, file);
                  await refresh();
                }, 'Image uploaded.');
            }}
          />
        </label>
      </div>
      <div className="tabs">
        <button
          className={bucket === 'cms-public' ? 'selected' : ''}
          onClick={() => setBucket('cms-public')}
        >
          <Globe size={16} />
          Public images
        </button>
        <button
          className={bucket === 'cms-private' ? 'selected' : ''}
          onClick={() => setBucket('cms-private')}
        >
          <Lock size={16} />
          Private files
        </button>
      </div>
      <div className="notice">
        {bucket === 'cms-public'
          ? 'Public images are visible to anyone with their URL, even when an article is a draft or unpublished. Only upload assets intended for public viewing.'
          : 'Private files are for your workspace only. Previews expire after 5 minutes; use Refresh to renew them. They cannot be inserted into public articles.'}{' '}
        PNG, JPEG, WebP or GIF · up to 5 MB each.
      </div>
      <div className="section-heading">
        <p className="muted">Showing up to 100 recent files</p>
        <button
          className="button"
          disabled={busy || loading}
          onClick={() => run(refresh)}
        >
          Refresh
        </button>
      </div>
      {loading ? (
        <p role="status">Loading media…</p>
      ) : items.length ? (
        <div className="media-grid">
          {items.map((m) => (
            <div className="card media-card" key={m.path}>
              <img src={m.url} alt={m.name} />
              <div>
                <p title={m.name}>{m.name}</p>
                <div className="section-heading">
                  <span className="muted small">
                    {bucket === 'cms-public' ? 'Public' : 'Private'}
                  </span>
                  <button
                    className="icon-button danger"
                    aria-label={`Delete ${m.name}`}
                    disabled={busy || bucket === 'cms-public'}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Delete this image? Articles using it will have a broken image.',
                        )
                      )
                        run(async () => {
                          await repo.removeMedia(m);
                          await refresh();
                        }, 'Image deleted.');
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Image size={32} />
          <h3>A home for your visuals</h3>
          <p>
            Upload your first {bucket === 'cms-public' ? 'public' : 'private'}{' '}
            image to get started.
          </p>
        </div>
      )}
    </>
  );
}

function Categories({
  categories,
  articles,
  workspace,
  repo,
  run,
  reload,
  busy,
}) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">A LITTLE ORGANIZATION</span>
          <h1>Categories</h1>
          <p className="muted">Make your content easier to find and explore.</p>
        </div>
      </div>
      <form
        className="card inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await repo.saveCategory({
              ...(editing ? { id: editing } : {}),
              workspace_id: workspace.id,
              name,
            });
            await reload();
            setName('');
            setEditing(null);
          }, 'Category saved.');
        }}
      >
        <label>
          {editing ? 'Rename category' : 'New category'}
          <input
            required
            maxLength={80}
            placeholder="e.g. Product updates"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="button primary" disabled={busy}>
          {editing ? 'Save changes' : 'Add category'}
        </button>
        {editing && (
          <button
            type="button"
            className="button"
            onClick={() => {
              setEditing(null);
              setName('');
            }}
          >
            Cancel
          </button>
        )}
      </form>
      <div className="card category-list">
        {categories.map((c) => (
          <div className="category-row" key={c.id}>
            <div className="category-icon">
              <FolderOpen size={20} />
            </div>
            <div className="grow">
              <strong>{c.name}</strong>
              <p className="muted small">
                {articles.filter((a) => a.category_id === c.id).length} articles
              </p>
            </div>
            <button
              className="icon-button"
              aria-label={`Rename ${c.name}`}
              onClick={() => {
                setEditing(c.id);
                setName(c.name);
              }}
            >
              <Pencil size={16} />
            </button>
            <button
              className="icon-button danger"
              aria-label={`Delete ${c.name}`}
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    `Delete ${c.name}? Reassign its articles first.`,
                  )
                )
                  run(async () => {
                    await repo.removeCategory(c.id, workspace.id);
                    await reload();
                  }, 'Category deleted.');
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {!categories.length && (
          <div className="empty-state">
            Add a category to organize your articles.
          </div>
        )}
      </div>
    </>
  );
}

function ApiPage({ workspace, demo }) {
  const endpoint = `${import.meta.env.VITE_SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co'}/rest/v1/rpc/list_published_articles`;
  const example = `fetch('${endpoint}', {\n  method: 'POST',\n  headers: {\n    'apikey': 'YOUR_PUBLISHABLE_KEY',\n    'Content-Type': 'application/json'\n  },\n  body: JSON.stringify({\n    workspace_slug: '${workspace.slug}',\n    page_size: 20,\n    page_offset: 0\n  })\n}).then(response => {\n  if (!response.ok) throw new Error('Content request failed');\n  return response.json();\n});`;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CREATE HERE. PUBLISH ANYWHERE.</span>
          <h1>API & delivery</h1>
          <p className="muted">
            Your content, ready for your company's website.
          </p>
        </div>
        <a
          className="button primary"
          href={`/example?workspace=${workspace.slug}`}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={16} />
          Open example website
        </a>
      </div>
      {demo && (
        <div className="notice">
          Sample mode uses this browser's local data. Connect Supabase to enable
          the real HTTP API.
        </div>
      )}
      <div className="api-grid">
        <div className="card padded">
          <h2>Connect your website</h2>
          <p>
            Use your public project key and workspace slug to read published
            articles. No visitor login is needed.
          </p>
          <pre className="code-sample">
            <code>{example}</code>
          </pre>
        </div>
        <aside className="card padded">
          <Globe className="green" size={30} />
          <h3>Only published content</h3>
          <p className="muted">
            Drafts and workspace membership are never returned by these delivery
            functions.
          </p>
          <label>
            Workspace slug
            <input readOnly value={workspace.slug} />
          </label>
          <h4>Fetch a single article</h4>
          <p className="muted">
            POST to <code>/rest/v1/rpc/get_published_article</code> with{' '}
            <code>workspace_slug</code> and <code>article_slug</code>.
          </p>
          <h4>Render safely</h4>
          <p className="muted">
            Sanitize the returned HTML before displaying it. See the example
            website and README for a complete integration.
          </p>
          <p className="muted">
            This is a public API. A workspace slug or publishable key is not a
            secret or access token.
          </p>
        </aside>
      </div>
    </>
  );
}

function WorkspaceSettings({ workspace, repo, run, busy, onUpdate, demo }) {
  const [name, setName] = useState(workspace.name);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE SETTINGS</span>
          <h1>Make it yours</h1>
          <p className="muted">A separate home for your company's content.</p>
        </div>
      </div>
      <form
        className="card padded settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await repo.renameWorkspace(workspace.id, name);
            onUpdate(name.trim());
          }, 'Workspace updated.');
        }}
      >
        <label>
          Workspace name
          <input
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            disabled={workspace.role !== 'admin' || demo}
          />
        </label>
        <label>
          Workspace slug
          <input readOnly value={workspace.slug} />
        </label>
        <p className="muted">
          The API uses this stable slug. Changing it requires your database
          operator and coordinated website updates.
        </p>
        <button
          className="button primary"
          disabled={busy || workspace.role !== 'admin' || demo}
        >
          Save workspace
        </button>
        <hr />
        <h3>People & permissions</h3>
        <p>
          Your role: <strong>{workspace.role}</strong>
        </p>
        <p className="muted">
          Editors manage articles, categories and media. Admins also manage
          workspace settings. Your operator creates accounts and assigns roles
          using the setup SQL. Self-service invitations are planned.
        </p>
      </form>
    </>
  );
}

export default function App() {
  if (configurationError)
    return (
      <div className="boot">
        <div className="card padded">
          <h1>Complete your Supabase setup</h1>
          <p>{configurationError}</p>
          <p>
            See README.md for setup instructions. No credentials need to be
            shared in chat.
          </p>
        </div>
      </div>
    );
  return (
    <Suspense
      fallback={
        <div className="boot" role="status">
          Opening Content Studio…
        </div>
      }
    >
      {window.location.pathname === '/kb' ||
      window.location.pathname.startsWith('/kb/') ? (
        <KnowledgeBase />
      ) : configured &&
        import.meta.env.VITE_CMS_HOSTNAME &&
        window.location.hostname !== import.meta.env.VITE_CMS_HOSTNAME ? (
        <KnowledgeBase domain />
      ) : window.location.pathname.startsWith('/example') ? (
        <PublicSite />
      ) : (
        <Studio />
      )}
    </Suspense>
  );
}
function Studio() {
  const demo = !configured;
  const repo = useMemo(() => repository(demo), [demo]);
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(!demo);
  const [recovering, setRecovering] = useState(
    window.location.pathname === '/reset-password',
  );
  const [workspaces, setWorkspaces] = useState([]);
  const [workspaceId, setWorkspaceId] = useState('');
  const [data, setData] = useState({ articles: [], categories: [] });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('Overview');
  const [article, setArticle] = useState(null);
  const [websiteDirty, setWebsiteDirty] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState('updated');
  const [articlePage, setArticlePage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const workspace = workspaces.find((w) => w.id === workspaceId);
  const run = useCallback(async (task, success) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await task();
      if (success) setMessage({ type: 'success', text: success });
      return result ?? true;
    } catch (e) {
      setMessage({
        type: 'error',
        text: e.message || 'Something went wrong. Please try again.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (demo) return;
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (active) {
        if (error) setMessage({ type: 'error', text: error.message });
        setSession(data.session);
        setAuthLoading(false);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, value) => {
      if (_event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(value);
      setAuthLoading(false);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [demo]);
  useEffect(() => {
    if (!demo && !session) {
      setWorkspaces([]);
      setWorkspaceId('');
      setArticle(null);
      setData({ articles: [], categories: [] });
      return;
    }
    let active = true;
    setLoading(true);
    repo
      .workspaces(session?.user.id)
      .then((rows) => {
        if (active) {
          setWorkspaces(rows);
          setWorkspaceId((current) =>
            rows.some((w) => w.id === current) ? current : rows[0]?.id || '',
          );
        }
      })
      .catch((e) => {
        if (active) setMessage({ type: 'error', text: e.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [demo, repo, session?.user.id]);
  const reload = useCallback(async () => {
    if (workspaceId) setData(await repo.load(workspaceId));
  }, [repo, workspaceId]);
  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    setLoading(true);
    setData({ articles: [], categories: [] });
    repo
      .load(workspaceId)
      .then((rows) => {
        if (active) setData(rows);
      })
      .catch((e) => {
        if (active) setMessage({ type: 'error', text: e.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repo, workspaceId]);
  const sorted = [...data.articles].sort(
    (a, b) => new Date(b.updated_at) - new Date(a.updated_at),
  );
  useEffect(() => {
    setArticlePage(0);
  }, [query, filter, categoryFilter, sortOrder, workspaceId]);
  const visible = sorted
    .filter(
      (a) =>
        (filter === 'all' ||
          a.status === filter ||
          (filter === 'changed' &&
            a.status === 'published' &&
            a.revision !== a.published_revision)) &&
        (categoryFilter === 'all' ||
          (a.category_id || 'none') === categoryFilter) &&
        `${a.title} ${a.summary} ${a.author} ${a.slug}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sortOrder === 'title'
        ? a.title.localeCompare(b.title)
        : sortOrder === 'oldest'
          ? new Date(a.updated_at) - new Date(b.updated_at)
          : new Date(b.updated_at) - new Date(a.updated_at),
    );
  const pageCount = Math.max(1, Math.ceil(visible.length / 20));
  const currentArticlePage = Math.min(articlePage, pageCount - 1);
  const published = data.articles.filter(
    (a) => a.status === 'published',
  ).length;
  function navigate(next) {
    if (
      (article || websiteDirty) &&
      !window.confirm('Leave the editor? Any unsaved changes will be lost.')
    )
      return;
    setArticle(null);
    setPage(next);
    setMobileNav(false);
    setQuery('');
    setFilter('all');
    setCategoryFilter('all');
    setArticlePage(0);
  }
  const create = (template) => {
    setArticle(newArticle(workspace.id, template));
    setChoosing(false);
    setPage('Articles');
  };
  async function save(value, action) {
    if (article?.kind === 'template')
      return run(async () => {
        const saved = await repo.saveTemplate({
          id: value.id,
          workspace_id: workspace.id,
          revision: value.revision,
          name: value.title,
          description: value.summary,
          content: value.content,
        });
        return templateDraft(workspace.id, saved);
      }, 'Template saved. Existing articles are unchanged.');
    return run(
      async () => {
        const result = await repo.save(value, action);
        await reload();
        return result;
      },
      action === 'publish'
        ? 'Article published. Your website can now retrieve it.'
        : 'Draft saved. The public version has not changed.',
    );
  }
  async function unpublish(value) {
    return run(async () => {
      const result = await repo.unpublish(value);
      await reload();
      return result;
    }, 'Article unpublished. It is no longer available through the public API.');
  }
  async function restore(value, revision) {
    return run(async () => {
      const result = await repo.restore(value, revision);
      await reload();
      return result;
    }, 'Revision restored as a new draft. The public version has not changed.');
  }
  function table(rows) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Article</th>
              <th>Status</th>
              <th>Category</th>
              <th>Updated</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>
                  <button
                    className="article-link"
                    onClick={() => {
                      setArticle(a);
                      setPage('Articles');
                    }}
                  >
                    <span className="file-icon">
                      <FileText size={19} />
                    </span>
                    <span>
                      <strong>{a.title}</strong>
                      <small>{a.author}</small>
                    </span>
                  </button>
                </td>
                <td>
                  <Status status={a.status} />
                  {a.status === 'published' &&
                    a.revision !== a.published_revision && (
                      <small className="change-label">
                        Unpublished changes
                      </small>
                    )}
                </td>
                <td className="muted">
                  {data.categories.find((c) => c.id === a.category_id)?.name ||
                    'Uncategorized'}
                </td>
                <td className="muted nowrap">{date(a.updated_at)}</td>
                <td>
                  <button
                    className="icon-button"
                    disabled={busy}
                    aria-label={`Duplicate ${a.title}`}
                    onClick={() =>
                      run(async () => {
                        const copy = await repo.duplicate(a);
                        await reload();
                        setArticle(copy);
                        setPage('Articles');
                      }, 'Article duplicated as a draft.')
                    }
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    disabled={busy}
                    className="icon-button danger"
                    aria-label={`Delete ${a.title}`}
                    onClick={() => {
                      if (window.confirm(`Permanently delete “${a.title}”?`))
                        run(async () => {
                          await repo.removeArticle(
                            a.id,
                            workspace.id,
                            a.revision,
                          );
                          await reload();
                        }, 'Article deleted.');
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty-state">
            <FileText size={30} />
            <h3>
              {query || filter !== 'all' || categoryFilter !== 'all'
                ? 'No matching articles'
                : 'Your next story starts here'}
            </h3>
            <p>
              {query || filter !== 'all' || categoryFilter !== 'all'
                ? 'Try a different search, category or status.'
                : 'Create an article or choose a template to get started.'}
            </p>
          </div>
        )}
      </div>
    );
  }
  if (authLoading)
    return (
      <div className="boot" role="status">
        Opening Content Studio…
      </div>
    );
  if (!demo && !session) return <Login />;
  if (!demo && recovering)
    return (
      <ResetPassword
        onDone={(updated = true) => {
          setRecovering(false);
          window.history.replaceState({}, '', '/');
          if (updated)
            setMessage({ type: 'success', text: 'Password updated.' });
        }}
      />
    );
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <a href="/" className="brand">
          <span className="brand-icon">
            <BookOpen size={22} />
          </span>
          Content Studio
        </a>
        <div className="workspace-switch">
          <span className="workspace-avatar">
            {(workspace?.name || 'W').slice(0, 1)}
          </span>
          <div>
            <label className="sr-only" htmlFor="workspace">
              Workspace
            </label>
            <select
              id="workspace"
              value={workspaceId}
              disabled={busy}
              onChange={(e) => {
                if (
                  (article || websiteDirty) &&
                  !window.confirm(
                    'Switch workspace and discard unsaved changes?',
                  )
                )
                  return;
                setWorkspaceId(e.target.value);
                setArticle(null);
                setPage('Overview');
              }}
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <span>
              {demo
                ? 'Sample workspace'
                : `${workspace?.role || 'Member'} workspace`}
            </span>
          </div>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav>
          {navigation
            .filter(
              ([name]) =>
                name !== 'Website Builder' || workspace?.role === 'admin',
            )
            .map(([name, Icon]) => (
              <button
                className={page === name ? 'nav-item selected' : 'nav-item'}
                key={name}
                onClick={() => navigate(name)}
              >
                <Icon size={19} />
                {name}
                {name === 'Articles' && (
                  <span className="nav-count">{data.articles.length}</span>
                )}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tiny-icon">
              <Globe size={20} />
            </span>
            <strong>Your content, everywhere.</strong>
            <p>
              One workspace. Any website.
              <br />
              Built to grow with you.
            </p>
            <button onClick={() => navigate('API & delivery')}>
              Explore the API <ChevronRight size={15} />
            </button>
          </div>
          <div className="user-row">
            <span className="user-avatar">
              {demo ? 'S' : session?.user.email?.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{demo ? 'Sample editor' : session?.user.email}</strong>
              <small>
                {demo ? 'Local demo · no account needed' : workspace?.role}
              </small>
            </div>
            {!demo && (
              <button
                className="icon-button"
                aria-label="Sign out"
                onClick={() => {
                  if (
                    (!article && !websiteDirty) ||
                    window.confirm('Sign out and discard unsaved changes?')
                  )
                    run(async () => {
                      const { error } = await supabase.auth.signOut();
                      if (error) throw error;
                    });
                }}
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              aria-label="Toggle navigation"
              onClick={() => setMobileNav(!mobileNav)}
            >
              <PanelLeftClose size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{page}</strong>
          </div>
          <span className="topbar-label">
            {demo ? 'SAMPLE MODE' : 'CONTENT STUDIO'}
            <span className="avatar-small">
              {workspace?.name?.slice(0, 1) || 'C'}
            </span>
          </span>
        </header>
        <main>
          {demo && (
            <div className="sample-banner">
              <span>
                <strong>Make yourself at home.</strong> This is sample content,
                saved only in this browser.
              </span>
              <button onClick={() => navigate('API & delivery')}>
                Connect your website <ChevronRight size={15} />
              </button>
            </div>
          )}
          {message && (
            <div
              className={`toast ${message.type}`}
              role={message.type === 'error' ? 'alert' : 'status'}
            >
              <span>{message.text}</span>
              <button
                aria-label="Dismiss message"
                className="icon-button"
                onClick={() => setMessage(null)}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {loading ? (
            <div className="empty-state" role="status">
              Loading your workspace…
            </div>
          ) : !workspace ? (
            <div className="card padded">
              <h1>No workspace assigned</h1>
              <p>
                Ask your operator to create a workspace and membership using
                supabase/provision.example.sql.
              </p>
              <button
                className="button"
                onClick={() => window.location.reload()}
              >
                Check again
              </button>
            </div>
          ) : article ? (
            <ArticleEditor
              key={`${article.kind || 'article'}-${article.id || `new-${article.content.slice(0, 20)}`}`}
              mode={article.kind === 'template' ? 'template' : 'article'}
              article={article}
              categories={data.categories}
              repo={repo}
              onSave={save}
              onUnpublish={unpublish}
              onRestore={restore}
              onClose={() => {
                setArticle(null);
                setPage(article.kind === 'template' ? 'Templates' : 'Articles');
              }}
              busy={busy}
              onError={(text) => setMessage({ type: 'error', text })}
            />
          ) : (
            <>
              {page === 'Overview' && (
                <>
                  <div className="page-heading">
                    <div>
                      <span className="eyebrow">A HOME FOR YOUR IDEAS</span>
                      <h1>Your content, at a glance.</h1>
                      <p className="muted">
                        Create something useful. Share it everywhere.
                      </p>
                    </div>
                    <button
                      className="button primary"
                      onClick={() => setChoosing(true)}
                    >
                      <Plus size={18} />
                      Create article
                    </button>
                  </div>
                  <div className="stats-grid">
                    {[
                      [
                        Files,
                        'Total articles',
                        data.articles.length,
                        'All the content in your workspace',
                        'all',
                      ],
                      [
                        Globe,
                        'Published',
                        published,
                        'Live and ready for your readers',
                        'published',
                      ],
                      [
                        Pencil,
                        'Drafts',
                        data.articles.length - published,
                        'Ideas taking shape',
                        'draft',
                      ],
                    ].map(([Icon, title, count, caption, value]) => (
                      <button
                        className={`card stat-card ${value}`}
                        key={title}
                        onClick={() => {
                          setPage('Articles');
                          setFilter(value);
                        }}
                      >
                        <div className="stat-top">
                          <span>{title}</span>
                          <span className="stat-icon">
                            <Icon size={20} />
                          </span>
                        </div>
                        <strong className="stat-number">
                          {count.toString().padStart(2, '0')}
                        </strong>
                        <span className="muted">{caption}</span>
                      </button>
                    ))}
                  </div>
                  <div className="card recent-card">
                    <div className="section-heading">
                      <div>
                        <h2>Recently updated</h2>
                        <p className="muted">Pick up where you left off.</p>
                      </div>
                      <button
                        className="text-button"
                        onClick={() => setPage('Articles')}
                      >
                        View all articles <ChevronRight size={16} />
                      </button>
                    </div>
                    {table(sorted.slice(0, 5))}
                  </div>
                  <div className="bottom-grid">
                    <section className="card template-promo">
                      <span className="promo-icon">
                        <Blocks size={27} />
                      </span>
                      <div>
                        <span className="eyebrow">SKIP THE BLANK PAGE</span>
                        <h2>A starting point for every story.</h2>
                        <p className="muted">
                          From product updates to helpful guides,
                          <br />
                          give your next article a head start.
                        </p>
                        <button
                          className="button"
                          onClick={() => setPage('Templates')}
                        >
                          Explore templates <ChevronRight size={16} />
                        </button>
                      </div>
                      <div className="paper-art" aria-hidden="true">
                        <div />
                        <div />
                        <div />
                        <div />
                      </div>
                    </section>
                    <section className="card delivery-promo">
                      <span className="eyebrow">BUILT TO BE HEADLESS</span>
                      <h2>Your website. Your style.</h2>
                      <p>
                        Manage content here. Deliver it to any website through a
                        simple API.
                      </p>
                      <button onClick={() => setPage('API & delivery')}>
                        See how it works <ChevronRight size={16} />
                      </button>
                      <Code2 size={70} className="delivery-decoration" />
                    </section>
                  </div>
                </>
              )}
              {page === 'Articles' && (
                <>
                  <div className="page-heading">
                    <div>
                      <span className="eyebrow">YOUR CONTENT COLLECTION</span>
                      <h1>Articles</h1>
                      <p className="muted">
                        Blogs, guides, FAQs and everything in between.
                      </p>
                    </div>
                    <button
                      className="button primary"
                      onClick={() => setChoosing(true)}
                    >
                      <Plus size={18} />
                      Create article
                    </button>
                  </div>
                  <div className="card">
                    <div className="article-filters">
                      <div className="tabs">
                        {[
                          ['all', 'All articles'],
                          ['published', 'Published'],
                          ['draft', 'Drafts'],
                          ['changed', 'Unpublished changes'],
                        ].map(([value, label]) => (
                          <button
                            key={value}
                            className={filter === value ? 'selected' : ''}
                            onClick={() => setFilter(value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <label className="search">
                        <Search size={17} />
                        <input
                          aria-label="Search articles"
                          placeholder="Search articles…"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="collection-controls">
                      <label>
                        Filter category
                        <select
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                        >
                          <option value="all">All categories</option>
                          <option value="none">Uncategorized</option>
                          {data.categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Sort articles
                        <select
                          value={sortOrder}
                          onChange={(e) => setSortOrder(e.target.value)}
                        >
                          <option value="updated">Recently updated</option>
                          <option value="oldest">Oldest updated</option>
                          <option value="title">Title A–Z</option>
                        </select>
                      </label>
                      <span className="muted">
                        {visible.length} matching articles
                      </span>
                    </div>
                    {table(
                      visible.slice(
                        currentArticlePage * 20,
                        (currentArticlePage + 1) * 20,
                      ),
                    )}
                    <div className="collection-controls">
                      <button
                        className="button"
                        disabled={currentArticlePage === 0}
                        onClick={() => setArticlePage(currentArticlePage - 1)}
                      >
                        Previous page
                      </button>
                      <span>
                        Page {currentArticlePage + 1} of {pageCount}
                      </span>
                      <button
                        className="button"
                        disabled={currentArticlePage + 1 >= pageCount}
                        onClick={() => setArticlePage(currentArticlePage + 1)}
                      >
                        Next page
                      </button>
                    </div>
                  </div>
                </>
              )}
              {page === 'Categories' && (
                <Categories
                  key={workspace.id}
                  {...data}
                  workspace={workspace}
                  repo={repo}
                  run={run}
                  reload={reload}
                  busy={busy}
                />
              )}
              {page === 'Media' && (
                <MediaLibrary
                  key={workspace.id}
                  repo={repo}
                  workspace={workspace}
                  run={run}
                  busy={busy}
                />
              )}
              {page === 'Templates' && (
                <TemplatesPage
                  key={workspace.id}
                  repo={repo}
                  workspace={workspace}
                  run={run}
                  busy={busy}
                  onChoose={create}
                  onEdit={(template) =>
                    setArticle(templateDraft(workspace.id, template))
                  }
                />
              )}
              {page === 'Website Builder' && workspace.role === 'admin' && (
                <WebsiteBuilder
                  key={workspace.id}
                  workspace={workspace}
                  repo={repo}
                  demo={demo}
                  onDirtyChange={setWebsiteDirty}
                />
              )}
              {page === 'API & delivery' && (
                <ApiPage workspace={workspace} demo={demo} />
              )}
              {page === 'Settings' && (
                <WorkspaceSettings
                  key={workspace.id}
                  workspace={workspace}
                  repo={repo}
                  run={run}
                  busy={busy}
                  demo={demo}
                  onUpdate={(name) =>
                    setWorkspaces((rows) =>
                      rows.map((w) =>
                        w.id === workspace.id ? { ...w, name } : w,
                      ),
                    )
                  }
                />
              )}
            </>
          )}
          <footer className="studio-footer">
            <span>Content Studio</span>
          </footer>
        </main>
      </div>
      {choosing && workspace && (
        <Suspense
          fallback={
            <div className="modal-backdrop">
              <div className="modal" role="status">
                Loading templates…
              </div>
            </div>
          }
        >
          <TemplateChooser
            key={workspace.id}
            repo={repo}
            workspace={workspace}
            onChoose={create}
            onClose={() => setChoosing(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
