import { beforeEach, expect, it } from 'vitest';
import {
  repository,
  sampleWorkspace,
  publishedItem,
  publishedList,
} from './data';
const repo = repository(true);
const workspace = sampleWorkspace.id;
beforeEach(() => localStorage.clear());
const original = async () =>
  (await repo.load(workspace)).articles.find((a) => a.id === 'sample-1');
it('freezes all public fields including category during draft changes', async () => {
  const a = await original();
  const publicA = await publishedItem(sampleWorkspace.slug, a.slug);
  await repo.saveCategory({
    id: a.category_id,
    workspace_id: workspace,
    name: 'Unpublished category name',
  });
  const draft = await repo.save({
    ...a,
    title: 'B',
    author: 'B author',
    summary: 'B summary',
    slug: 'new-slug',
    content: '<p>B</p>',
  });
  expect(await publishedItem(sampleWorkspace.slug, a.slug)).toEqual(publicA);
  expect(await publishedItem(sampleWorkspace.slug, 'new-slug')).toBeUndefined();
  await repo.save(draft, 'publish');
  const published = await publishedItem(sampleWorkspace.slug, a.slug);
  expect(published.title).toBe('B');
  expect(published.category).toBe('Unpublished category name');
  expect(published.slug).toBe('new-slug');
  expect((await publishedItem(sampleWorkspace.slug, 'new-slug')).id).toBe(a.id);
  expect(
    (await publishedList(sampleWorkspace.slug)).filter((p) => p.id === a.id),
  ).toHaveLength(1);
});
it('rejects stale saves, publication, unpublication and deletion', async () => {
  const a = await original();
  await repo.save({ ...a, title: 'New working draft' });
  await expect(repo.save(a)).rejects.toThrow('STALE_EDIT');
  await expect(repo.save(a, 'publish')).rejects.toThrow('STALE_EDIT');
  await expect(repo.unpublish(a)).rejects.toThrow('STALE_EDIT');
  await expect(repo.removeArticle(a.id, workspace, a.revision)).rejects.toThrow(
    'STALE_EDIT',
  );
});
it('protects public assets from removal', async () => {
  await expect(
    repo.removeMedia({ bucket: 'cms-public', path: 'any.png' }),
  ).rejects.toThrow('immutable');
});
it('restores a revision as a draft while retaining the latest public version', async () => {
  const a = await original();
  const published = await repo.save(
    { ...a, title: 'New live title' },
    'publish',
  );
  const restored = await repo.restore(published, 1);
  expect(restored.title).toBe(a.title);
  expect(restored.revision).toBe(3);
  expect((await repo.revisions(restored)).map((r) => r.revision)).toEqual([
    3, 2, 1,
  ]);
  expect((await publishedItem(sampleWorkspace.slug, a.slug)).title).toBe(
    'New live title',
  );
  await expect(repo.restore(published, 1)).rejects.toThrow('STALE_EDIT');
});
it('duplicates a publication as an independent draft with a unique URL', async () => {
  const a = await original();
  const b = await repo.duplicate(a);
  const c = await repo.duplicate(a);
  expect(b.status).toBe('draft');
  expect(b.id).not.toBe(a.id);
  expect(b.slug).not.toBe(c.slug);
  expect(b.content).toBe(a.content);
  expect(b.published_revision).toBeNull();
  expect(await publishedItem(sampleWorkspace.slug, b.slug)).toBeUndefined();
  await repo.save({ ...b, title: 'Changed copy' });
  expect((await original()).title).toBe(a.title);
});
it('removes history with an article and paginates it newest first', async () => {
  let a = await original();
  for (let i = 0; i < 21; i++)
    a = await repo.save({ ...a, title: `Change ${i}` });
  expect(await repo.revisions(a)).toHaveLength(20);
  expect((await repo.revisions(a, 20)).map((r) => r.revision)).toEqual([2, 1]);
  await repo.removeArticle(a.id, workspace, a.revision);
  expect(await repo.revisions(a)).toHaveLength(0);
});
it('keeps drafts independent of unpublish and retains original links on republish', async () => {
  const a = await original();
  const draft = await repo.save({
    ...a,
    slug: 'new-link',
    content: '<p>New draft</p>',
  });
  const unpublished = await repo.unpublish(draft);
  expect(await publishedItem(sampleWorkspace.slug, a.slug)).toBeUndefined();
  expect(unpublished.content).toBe('<p>New draft</p>');
  await repo.save(unpublished, 'publish');
  expect((await publishedItem(sampleWorkspace.slug, a.slug)).content).toBe(
    '<p>New draft</p>',
  );
});
