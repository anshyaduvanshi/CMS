import { useEffect, useState } from 'react';
import { ArticlePreview } from './Editor';

export default function RevisionHistory({
  article,
  repo,
  onRestore,
  onClose,
  busy,
}) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    let active = true;
    repo
      .revisions(article)
      .then((result) => {
        if (active) {
          setRows(result);
          setMore(result.length === 20);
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
  }, [repo, article.id, article.workspace_id]);
  async function loadMore() {
    setLoading(true);
    setError('');
    try {
      const result = await repo.revisions(article, rows.length);
      setRows((current) => [...current, ...result]);
      setMore(result.length === 20);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal history-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Revision history"
      >
        <div className="modal-heading">
          <h2>Revision history</h2>
          <button
            autoFocus
            className="button"
            onClick={onClose}
            disabled={busy}
          >
            Close history
          </button>
        </div>
        <p className="muted">
          Restore saves a new draft. Your live publication stays unchanged until
          you publish. Removed categories become Uncategorized.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <ol className="revision-list">
          {rows.map((row) => (
            <li key={row.id}>
              <div>
                <strong>
                  Revision {row.revision}: {row.snapshot.title}
                </strong>
                <p className="muted small">
                  {new Date(row.saved_at).toLocaleString()} · {row.action}
                  {row.revision === article.revision && ' · Current'}
                </p>
              </div>
              <div className="actions">
                <button
                  className="button"
                  onClick={() => setPreview(row.snapshot)}
                >
                  Preview revision {row.revision}
                </button>
                <button
                  className="button"
                  disabled={busy || row.revision === article.revision}
                  onClick={async () => {
                    if (
                      window.confirm(
                        'Restore this revision as a new draft? Unsaved edits in the editor will be replaced.',
                      )
                    ) {
                      if (await onRestore(row.revision)) onClose();
                      else
                        setError(
                          'Revision was not restored. Close history to see the error details. Your current content is unchanged.',
                        );
                    }
                  }}
                >
                  Restore revision {row.revision}
                </button>
              </div>
            </li>
          ))}
        </ol>
        {loading && <p role="status">Loading revisions…</p>}
        {!loading && !error && !rows.length && <p>No saved revisions yet.</p>}
        {more && (
          <button
            className="button"
            onClick={loadMore}
            disabled={loading || busy}
          >
            Load older revisions
          </button>
        )}
      </section>
      {preview && (
        <ArticlePreview article={preview} onClose={() => setPreview(null)} />
      )}
    </div>
  );
}
