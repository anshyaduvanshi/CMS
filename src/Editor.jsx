import VideoNode from './VideoNode';
import { useEffect, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Code2,
  Link,
  ImagePlus,
  Video,
  Undo2,
  Redo2,
  Eye,
  X,
} from 'lucide-react';
import { sanitize, slugify, safeVideoUrl } from './content';
import RevisionHistory from './RevisionHistory';

export function ArticlePreview({ article, onClose, template = false }) {
  return (
    <div className="modal-backdrop">
      <section
        className="modal preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={template ? 'Template preview' : 'Article preview'}
      >
        <div className="modal-heading">
          <span className="eyebrow">
            {template ? 'TEMPLATE PREVIEW' : 'CONTENT PREVIEW'}
          </span>
          <button
            autoFocus
            className="icon-button"
            onClick={onClose}
            aria-label="Close preview"
          >
            <X size={20} />
          </button>
        </div>
        <p className="muted">
          {template
            ? 'This content will be copied into a new draft.'
            : 'Your website controls the final appearance.'}
        </p>
        <h1>{article.title || 'Untitled article'}</h1>
        <p className="lead">{article.summary}</p>
        {!template && (
          <p className="byline">By {article.author || 'Your author'}</p>
        )}
        <div
          className="prose"
          dangerouslySetInnerHTML={{ __html: sanitize(article.content) }}
        />
      </section>
    </div>
  );
}

export default function ArticleEditor({
  article,
  categories,
  repo,
  onSave,
  onUnpublish,
  onRestore,
  onClose,
  busy,
  onError,
  mode = 'article',
}) {
  const isTemplate = mode === 'template';
  const [form, setForm] = useState({ ...article });
  const [autoSlug, setAutoSlug] = useState(!article.slug);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [images, setImages] = useState(null);
  const [alt, setAlt] = useState('');
  const [history, setHistory] = useState(false);
  function change(key, value) {
    if (key === 'slug') setAutoSlug(!value.trim());
    setForm((f) => ({
      ...f,
      [key]: value,
      ...(key === 'title' && autoSlug && !f.id ? { slug: slugify(value) } : {}),
    }));
    setDirty(true);
  }
  const editor = useEditor({
    extensions: [
      VideoNode,
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: { rel: 'noopener noreferrer' },
        },
      }),
      Image.configure({ allowBase64: true }),
    ],
    content: sanitize(article.content),
    editorProps: {
      attributes: {
        'aria-label': 'Article content',
        role: 'textbox',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor }) => change('content', editor.getHTML()),
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive('bold'),
      italic: editor?.isActive('italic'),
      heading: editor?.isActive('heading'),
      bullet: editor?.isActive('bulletList'),
      ordered: editor?.isActive('orderedList'),
      code: editor?.isActive('codeBlock'),
      link: editor?.isActive('link'),
    }),
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const close = () => {
    if (!dirty || window.confirm('Discard your unsaved changes?')) onClose();
  };
  async function submit(action) {
    const saved = await onSave(form, action);
    if (saved) {
      setForm(saved);
      setDirty(false);
    }
  }
  async function unpublish() {
    if (dirty) {
      onError(
        'Save your draft before unpublishing, so your edits are preserved.',
      );
      return;
    }
    if (
      !window.confirm(
        'Unpublish this article? It will disappear from the public API and example website.',
      )
    )
      return;
    const saved = await onUnpublish(form);
    if (saved) {
      setForm(saved);
      setDirty(false);
    }
  }
  function addLink() {
    const value = window.prompt(
      'Link URL (https:// or mailto:)',
      editor.getAttributes('link').href || 'https://',
    );
    if (value === null) return;
    if (!value) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    if (!/^(https?:\/\/|mailto:)/i.test(value)) {
      onError('Use an https://, http:// or mailto: link.');
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: value })
      .run();
  }
  const tools = [
    [
      'Bold',
      Bold,
      () => editor.chain().focus().toggleBold().run(),
      active?.bold,
    ],
    [
      'Italic',
      Italic,
      () => editor.chain().focus().toggleItalic().run(),
      active?.italic,
    ],
    [
      'Heading',
      Heading2,
      () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      active?.heading,
    ],
    [
      'Bullet list',
      List,
      () => editor.chain().focus().toggleBulletList().run(),
      active?.bullet,
    ],
    [
      'Numbered list',
      ListOrdered,
      () => editor.chain().focus().toggleOrderedList().run(),
      active?.ordered,
    ],
    [
      'Code block',
      Code2,
      () => editor.chain().focus().toggleCodeBlock().run(),
      active?.code,
    ],
    ['Link', Link, addLink, active?.link],
    [
      'Insert image',
      ImagePlus,
      Video,
      async () => {
        try {
          setImages(await repo.media(article.workspace_id, 'cms-public'));
        } catch (e) {
          onError(e.message);
        }
      },
    ],
    [
      'Insert video',
      Video,
      () => {
        const value = window.prompt('HTTPS video URL (MP4 or WebM)');
        if (!value) return;
        const src = safeVideoUrl(value.trim());
        if (!src) {
          onError('Enter an HTTPS URL for a hosted video file.');
          return;
        }
        editor
          .chain()
          .focus()
          .insertContent({ type: 'video', attrs: { src } })
          .run();
      },
    ],
    ['Undo', Undo2, () => editor.chain().focus().undo().run()],
    ['Redo', Redo2, () => editor.chain().focus().redo().run()],
  ];
  return (
    <section className="editor-page">
      <div className="page-heading">
        <div>
          <button className="text-button" onClick={close}>
            {isTemplate ? 'Back to templates' : 'Back to articles'}
          </button>
          <h1>
            {isTemplate
              ? form.id
                ? 'Edit template'
                : 'Create a template'
              : form.id
                ? 'Edit article'
                : 'Create an article'}
          </h1>
          <p className="muted">
            {dirty
              ? 'You have unsaved changes.'
              : 'Shape your content, then share it with the world.'}
          </p>
        </div>
        <div className="actions">
          {!isTemplate && form.id && (
            <button
              className="button"
              disabled={busy}
              onClick={() => setHistory(true)}
            >
              Revision history
            </button>
          )}
          <button className="button" onClick={() => setPreview(true)}>
            <Eye size={16} />
            Preview
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() => submit('draft')}
          >
            {isTemplate ? 'Save template' : 'Save draft'}
          </button>
          {!isTemplate && (
            <button
              className="button primary"
              disabled={busy}
              onClick={() => submit('publish')}
            >
              {busy
                ? 'Saving…'
                : form.status === 'published'
                  ? 'Publish changes'
                  : 'Publish article'}
            </button>
          )}
          {!isTemplate && form.status === 'published' && (
            <button className="button" disabled={busy} onClick={unpublish}>
              Unpublish
            </button>
          )}
        </div>
      </div>
      {!isTemplate && form.status === 'published' && (
        <div className="notice">
          This article has a live version. Save draft keeps that version
          unchanged. Publish changes replaces it with your current content.
          {form.revision !== form.published_revision &&
            ' You have saved changes that are not published.'}
        </div>
      )}
      <div className="editor-grid">
        <div className="card editor-main">
          <label>
            {isTemplate ? 'Template name' : 'Title'}
            <input
              className="title-input"
              placeholder={
                isTemplate
                  ? 'Name this reusable template'
                  : 'Give your article a title'
              }
              maxLength={200}
              value={form.title}
              onChange={(e) => change('title', e.target.value)}
            />
          </label>
          <label>
            {isTemplate ? 'Description' : 'Summary'}
            <textarea
              rows={3}
              maxLength={500}
              placeholder="A short introduction for your readers…"
              value={form.summary}
              onChange={(e) => change('summary', e.target.value)}
            />
          </label>
          <div className="field-label">Content</div>
          <div className="toolbar" aria-label="Formatting toolbar">
            {tools.map(([name, Icon, action, isActive]) => (
              <button
                key={name}
                type="button"
                className={isActive ? 'tool active' : 'tool'}
                aria-label={name}
                title={name}
                aria-pressed={Boolean(isActive)}
                disabled={!editor || busy}
                onClick={action}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
          <EditorContent editor={editor} />
        </div>
        <aside className="card article-settings">
          {isTemplate ? (
            <>
              <h3>Reusable workspace template</h3>
              <p className="muted">
                Save a structure your team can reuse. Each new article gets an
                independent copy of the content and starts as a draft.
              </p>
              <p className="muted">
                Editing or deleting a template does not change existing
                articles. Templates are never published to your website.
              </p>
            </>
          ) : (
            <>
              <h3>Article details</h3>
              <label>
                Tags (comma separated)
                <input
                  value={(form.tags || []).join(', ')}
                  onChange={(e) =>
                    change(
                      'tags',
                      e.target.value.split(',').map((t) => t.trimStart()),
                    )
                  }
                  onBlur={() =>
                    change(
                      'tags',
                      (form.tags || []).map((t) => t.trim()).filter(Boolean),
                    )
                  }
                  placeholder="setup, billing"
                />
              </label>
              <label>
                URL slug
                <input
                  value={form.slug}
                  maxLength={160}
                  onChange={(e) => change('slug', e.target.value)}
                  onBlur={() => {
                    const normalized = slugify(form.slug);
                    if (form.slug !== normalized) change('slug', normalized);
                  }}
                  aria-describedby="slug-help"
                  placeholder="your-article-slug"
                />
              </label>
              <p id="slug-help" className="muted small">
                Generated from your title. Spaces and punctuation become
                hyphens; uppercase letters become lowercase. Leave blank to
                generate on save. Saved URLs stay the same when you edit the
                title.
              </p>
              <button
                className="text-button"
                onClick={() => change('slug', slugify(form.title))}
              >
                Generate from title
              </button>
              <label>
                Category
                <select
                  value={form.category_id || ''}
                  onChange={(e) => change('category_id', e.target.value)}
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Author
                <input
                  placeholder="Name or editorial team"
                  value={form.author}
                  maxLength={120}
                  onChange={(e) => change('author', e.target.value)}
                />
              </label>
              <hr />
              <h4>Made for any website</h4>
              <p className="muted">
                Publish once. Your website fetches the content and chooses how
                it looks.
              </p>
            </>
          )}
          <p className="muted">
            Insert images from the public media library. Private media cannot be
            inserted here.
          </p>
        </aside>
      </div>
      {preview && (
        <ArticlePreview
          article={form}
          template={isTemplate}
          onClose={() => setPreview(false)}
        />
      )}
      {history && (
        <RevisionHistory
          article={form}
          repo={repo}
          busy={busy}
          onClose={() => setHistory(false)}
          onRestore={async (revision) => {
            const saved = await onRestore(form, revision);
            if (saved) {
              setForm(saved);
              editor.commands.setContent(sanitize(saved.content), {
                emitUpdate: false,
              });
              setDirty(false);
            }
            return saved;
          }}
        />
      )}
      {images && (
        <div className="modal-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Insert public image"
            className="modal"
          >
            <div className="modal-heading">
              <h2>Insert a public image</h2>
              <button
                autoFocus
                className="icon-button"
                aria-label="Close image picker"
                onClick={() => setImages(null)}
              >
                <X />
              </button>
            </div>
            <p className="muted">
              Upload images in Media first. All images here are publicly
              accessible.
            </p>
            <label>
              Alternative text
              <input
                value={alt}
                onChange={(e) => setAlt(e.target.value)}
                placeholder="Describe the image for readers"
              />
            </label>
            <div className="media-grid">
              {images.map((m) => (
                <button
                  key={m.path}
                  className="image-choice"
                  onClick={() => {
                    editor.chain().focus().setImage({ src: m.url, alt }).run();
                    setImages(null);
                    setAlt('');
                  }}
                >
                  <img src={m.url} alt={m.name} />
                  <span>{m.name}</span>
                </button>
              ))}
            </div>
            {images.length === 0 && (
              <p>
                No public images yet. Save your draft, then upload an image in
                Media.
              </p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
