import { useCallback, useEffect, useState } from 'react';
import { FileText, Plus, X, ChevronRight } from 'lucide-react';
import { templates as starters } from './content';
import { ArticlePreview } from './Editor';

function useTemplates(repo, workspaceId) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((n) => n + 1), []);
  useEffect(() => {
    let active = true;
    setRows([]);
    setError('');
    setLoading(true);
    repo
      .templates(workspaceId)
      .then((data) => {
        if (active) setRows(data);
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
  }, [repo, workspaceId, generation]);
  return { rows, error, loading, refresh };
}

function TemplateStatus({ loading, error, refresh }) {
  if (loading) return <p role="status">Loading workspace templates…</p>;
  if (error)
    return (
      <div className="notice" role="alert">
        {error}{' '}
        <button className="text-button" onClick={refresh}>
          Retry templates
        </button>
      </div>
    );
  return null;
}

export function TemplateChooser({ repo, workspace, onChoose, onClose }) {
  const state = useTemplates(repo, workspace.id);
  return (
    <div className="modal-backdrop">
      <section
        className="modal template-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Choose a template"
      >
        <div className="modal-heading">
          <h2>What will you create?</h2>
          <button
            autoFocus
            className="icon-button"
            aria-label="Close templates"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <p className="muted">
          Start blank or copy a template into an independent draft. Nothing is
          published automatically.
        </p>
        <h3>Starter templates</h3>
        <div className="template-options">
          {starters.map((t) => (
            <button key={t.id} onClick={() => onChoose(t)}>
              <FileText size={22} />
              <span>
                <strong>{t.name}</strong>
                <small>{t.description}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
        <h3>Workspace templates</h3>
        <TemplateStatus {...state} />
        {!state.loading && !state.error && !state.rows.length && (
          <p className="muted">
            Save a workspace template on the Templates page to use it here.
          </p>
        )}
        <div className="template-options">
          {state.rows.map((t) => (
            <button key={t.id} onClick={() => onChoose(t)}>
              <FileText size={22} />
              <span>
                <strong>{t.name}</strong>
                <small>{t.description}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function TemplatesPage({
  repo,
  workspace,
  run,
  busy,
  onEdit,
  onChoose,
}) {
  const state = useTemplates(repo, workspace.id);
  const [preview, setPreview] = useState(null);
  const allowed = ['admin', 'editor'].includes(workspace.role);
  const canManage = allowed && !state.loading && !state.error;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">REUSABLE CONTENT</span>
          <h1>Templates</h1>
          <p className="muted">
            Give your team a starting point. Every article keeps its own
            independent content.
          </p>
        </div>
        <button
          className="button primary"
          disabled={!canManage || busy}
          onClick={() => onEdit({})}
        >
          <Plus size={18} />
          Create template
        </button>
      </div>
      <h2>Workspace templates</h2>
      <TemplateStatus {...state} />
      {!state.loading && !state.error && !state.rows.length && (
        <div className="card padded">
          <p>
            No workspace templates yet. Create one or customize a starter below.
          </p>
        </div>
      )}
      <div className="template-grid">
        {state.rows.map((t) => (
          <section className="card template-card" key={t.id}>
            <span className="template-symbol">
              <FileText size={25} />
            </span>
            <h3>{t.name}</h3>
            <p className="muted">{t.description}</p>
            <div className="actions template-actions">
              <button
                className="button primary"
                disabled={busy || !allowed}
                onClick={() => onChoose(t)}
              >
                Use {t.name}
              </button>
              <button className="button" onClick={() => setPreview(t)}>
                Preview {t.name}
              </button>
              <button
                className="button"
                disabled={!canManage || busy}
                onClick={() => onEdit(t)}
              >
                Edit {t.name}
              </button>
              <button
                className="button"
                disabled={!canManage || busy}
                onClick={() =>
                  run(async () => {
                    const copy = await repo.duplicateTemplate(t);
                    onEdit(copy);
                  }, 'Template duplicated. Existing articles are unchanged.')
                }
              >
                Duplicate {t.name}
              </button>
              <button
                className="button danger"
                disabled={!canManage || busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete template “${t.name}”? Existing articles will keep their content.`,
                    )
                  )
                    run(async () => {
                      await repo.removeTemplate(t);
                      state.refresh();
                    }, 'Template deleted. Existing articles are unchanged.');
                }}
              >
                Delete {t.name}
              </button>
            </div>
          </section>
        ))}
      </div>
      <h2>Starter templates</h2>
      <p className="muted">
        Use these built-in structures directly, or customize a copy for your
        workspace.
      </p>
      <div className="template-grid">
        {starters.map((t) => (
          <section className="card template-card" key={t.id}>
            <span className="template-symbol">
              <FileText size={25} />
            </span>
            <h3>{t.name}</h3>
            <p className="muted">{t.description}</p>
            <div className="actions template-actions">
              <button
                className="button"
                disabled={busy || !allowed}
                onClick={() => onChoose(t)}
              >
                {t.id === 'blank' ? 'Create blank article' : `Use ${t.name}`}
              </button>
              <button className="button" onClick={() => setPreview(t)}>
                Preview {t.name}
              </button>
              <button
                className="button"
                disabled={!canManage || busy}
                onClick={() =>
                  onEdit({
                    name: t.id === 'blank' ? '' : t.name,
                    description: t.description,
                    content: t.content,
                  })
                }
              >
                Customize {t.name}
              </button>
            </div>
          </section>
        ))}
      </div>
      {preview && (
        <ArticlePreview
          template
          article={{
            title: preview.name,
            summary: preview.description,
            content: preview.content,
          }}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}
