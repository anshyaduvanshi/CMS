import { describe, it, expect } from 'vitest';
import {
  newArticle,
  sanitize,
  slugify,
  templates,
  validateArticle,
  validateImage,
} from './content';
import {
  repository,
  publishedList,
  publishedItem,
  sampleWorkspace,
} from './data';
describe('safe content handling', () => {
  it('removes scripts, handlers and executable link URLs', () => {
    const clean = sanitize(
      '<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">link</a><iframe src="https://evil.test"></iframe>',
    );
    expect(clean).not.toMatch(/script|onerror|iframe/);
  });
  it('preserves required rich text and multiple images', () => {
    const clean = sanitize(
      '<h2>Heading</h2><ol><li>Step</li></ol><pre><code>const a = 1;</code></pre><a href="https://example.com">Link</a><img src="https://example.com/1.png"><img src="https://example.com/2.png">',
    );
    expect(clean).toContain('<h2>');
    expect(clean.match(/<img/g)).toHaveLength(2);
    expect(clean).toContain('<pre><code>');
  });
  it('creates independent articles from templates', () => {
    const a = newArticle('a', templates[1]);
    const b = newArticle('b', templates[1]);
    a.content = 'Changed';
    expect(b.content).toEqual(templates[1].content);
    expect(a.workspace_id).not.toEqual(b.workspace_id);
  });
  it('generates clean slugs', () => {
    expect(slugify('Café: A fresh start!')).toBe('cafe-a-fresh-start');
  });
  it('rejects malformed article metadata and private media publication', () => {
    const a = { ...newArticle('a'), title: 'A', slug: 'a', author: 'Editor' };
    expect(() => validateArticle(a)).not.toThrow();
    expect(() => validateArticle({ ...a, slug: '../../bad' })).toThrow();
    expect(() =>
      validateArticle({
        ...a,
        status: 'published',
        content: 'cms-private/file',
      }),
    ).toThrow();
  });
  it('rejects oversized images and SVG', async () => {
    await expect(
      validateImage({ type: 'image/svg+xml', size: 50 }),
    ).rejects.toThrow('SVG');
    await expect(
      validateImage({ type: 'image/png', size: 5242881 }),
    ).rejects.toThrow('5 MB');
  });
  it('checks image signatures instead of trusting MIME alone', async () => {
    const file = {
      type: 'image/png',
      size: 8,
      slice: () => ({
        arrayBuffer: async () =>
          Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]).buffer,
      }),
    };
    await expect(validateImage(file)).resolves.toBeUndefined();
    await expect(
      validateImage({
        ...file,
        slice: () => ({ arrayBuffer: async () => new Uint8Array(8).buffer }),
      }),
    ).rejects.toThrow('contents');
  });
});
describe('sample mode publication lifecycle', () => {
  it('saves, publishes, unpublishes and deletes independent content', async () => {
    localStorage.clear();
    const repo = repository(true);
    const draft = await repo.save({
      ...newArticle(sampleWorkspace.id),
      title: 'Test article',
      slug: 'test-article',
      author: 'Sample author',
      content: '<p>Draft</p>',
    });
    expect(
      await publishedItem(sampleWorkspace.slug, draft.slug),
    ).toBeUndefined();
    const published = await repo.save(draft, 'publish');
    expect(
      (await publishedList(sampleWorkspace.slug)).some(
        (a) => a.id === published.id,
      ),
    ).toBe(true);
    expect(await publishedItem('another-company', draft.slug)).toBeNull();
    const unpublished = await repo.unpublish(published);
    expect(
      await publishedItem(sampleWorkspace.slug, draft.slug),
    ).toBeUndefined();
    await repo.removeArticle(draft.id, sampleWorkspace.id, unpublished.revision);
    expect(
      (await repo.load(sampleWorkspace.id)).articles.some(
        (a) => a.id === draft.id,
      ),
    ).toBe(false);
  });
});
