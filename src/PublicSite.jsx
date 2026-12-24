import { useEffect, useState } from 'react';
import { BookOpen, ArrowLeft } from 'lucide-react';
import {
  configured,
  publishedItem,
  publishedList,
  sampleWorkspace,
} from './data';
import { sanitize } from './content';
export default function PublicSite() {
  const params = new URLSearchParams(window.location.search);
  const workspace =
    params.get('workspace') || (!configured ? sampleWorkspace.slug : '');
  const slug = params.get('slug');
  const page = Math.max(0, parseInt(params.get('page') || '0', 10) || 0);
  const [rows, setRows] = useState(null);
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!workspace)
          throw new Error('Add ?workspace=your-company to the URL.');
        if (slug) {
          const data = await publishedItem(workspace, slug);
          if (active) setItem(data);
        } else {
          const data = await publishedList(workspace, page * 20);
          if (active) setRows(data);
        }
      } catch (e) {
        if (active) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [workspace, slug, page]);
  const href = (extra = '') =>
    `/example?workspace=${encodeURIComponent(workspace)}${extra}`;
  return (
    <div className="public-site">
      <header className="public-header">
        <a href={href()} className="brand">
          <BookOpen /> The reading room
        </a>
        <a href="/">Open Content Studio</a>
      </header>
      <main className="public-main">
        <span className="eyebrow">
          EXAMPLE WEBSITE · {configured ? 'PUBLIC API' : 'LOCAL SAMPLE CONTENT'}
        </span>
        {loading ? (
          <p role="status">Loading published content…</p>
        ) : error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : slug ? (
          item ? (
            <>
              <a className="back-link" href={href()}>
                <ArrowLeft size={16} />
                All articles
              </a>
              <h1>{item.title}</h1>
              <p className="lead">{item.summary}</p>
              <p className="byline">
                {item.author} ·{' '}
                {new Date(item.published_at).toLocaleDateString()}
              </p>
              <div
                className="prose"
                dangerouslySetInnerHTML={{ __html: sanitize(item.content) }}
              />
            </>
          ) : (
            <>
              <h1>Article not found</h1>
              <p>It may be unpublished or the URL may have changed.</p>
              <a href={href()}>Browse articles</a>
            </>
          )
        ) : (
          <>
            <h1>
              A little knowledge.
              <br />A lot of possibility.
            </h1>
            <p className="lead">
              Published content from <strong>{workspace}</strong>, presented by
              an independent website.
            </p>
            <div className="public-articles">
              {rows?.map((a) => (
                <a
                  className="card"
                  key={a.id}
                  href={href(`&slug=${encodeURIComponent(a.slug)}`)}
                >
                  <span className="eyebrow">{a.category || 'ARTICLE'}</span>
                  <h2>{a.title}</h2>
                  <p>{a.summary}</p>
                  <span className="byline">{a.author}</span>
                </a>
              ))}
            </div>
            {rows?.length === 0 && <p>No published articles on this page.</p>}
            <div className="actions">
              {page > 0 && (
                <a className="button" href={href(`&page=${page - 1}`)}>
                  Previous page
                </a>
              )}
              {rows?.length === 20 && (
                <a className="button" href={href(`&page=${page + 1}`)}>
                  Next page
                </a>
              )}
            </div>
          </>
        )}
      </main>
      <footer>Example frontend · Your company controls the design.</footer>
    </div>
  );
}
