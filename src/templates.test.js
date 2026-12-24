import { beforeEach, expect, it } from 'vitest';
import { newArticle, templates } from './content';
import {
  repository,
  sampleWorkspace,
  publishedItem,
  publishedList,
} from './data';
const repo = repository(true);
const workspace = sampleWorkspace.id;
const input = () => ({
  workspace_id: workspace,
  name: 'Team guide',
  description: 'Our reusable guide',
  content: '<h2>Team steps</h2><p>Start here.</p>',
});
beforeEach(() => localStorage.clear());
it('provides the required starters and keeps real record metadata out of new articles', () => {
  for (const name of [
    'Setup Guide',
    'Troubleshooting Guide',
    'Release Notes',
    'API Documentation',
  ])
    expect(templates.find((t) => t.name === name)?.content).toContain('<h2>');
  const draft = newArticle(workspace, {
    ...input(),
    id: 'template-id',
    revision: 9,
    status: 'published',
    author: 'Template author',
  });
  expect(draft.status).toBe('draft');
  expect(draft.id).toBeUndefined();
  expect(draft.revision).toBeUndefined();
  expect(draft.author).toBe('');
  expect(draft.slug).toBe('');
});
it('persists sanitized templates separately and duplicates them without sharing identity', async () => {
  const first = await repo.saveTemplate({
    ...input(),
    content: '<h2>Steps</h2><script>alert(1)</script>',
  });
  expect(first.content).toBe('<h2>Steps</h2>');
  const duplicate = await repo.duplicateTemplate(first);
  expect(duplicate.id).not.toBe(first.id);
  expect(duplicate.name).toBe('Team guide (copy)');
  await repo.saveTemplate({ ...duplicate, content: '<p>Copy changed</p>' });
  expect(
    (await repository(true).templates(workspace)).find((t) => t.id === first.id)
      .content,
  ).toBe('<h2>Steps</h2>');
  expect((await repo.load(workspace)).articles).toHaveLength(4);
});
it('template edits and deletion leave draft, publication and article history unchanged', async () => {
  const template = await repo.saveTemplate(input());
  const first = await repo.save({
    ...newArticle(workspace, template),
    title: 'New guide',
    author: 'Editor',
  });
  const second = await repo.save({
    ...newArticle(workspace, template),
    title: 'Another guide',
    author: 'Editor',
  });
  expect(await publishedItem(sampleWorkspace.slug, first.slug)).toBeUndefined();
  await repo.save(first, 'publish');
  const publicBefore = await publishedItem(sampleWorkspace.slug, first.slug);
  const revisionsBefore = await repo.revisions(first);
  const changed = await repo.saveTemplate({
    ...template,
    content: '<p>Different future guide</p>',
  });
  await repo.removeTemplate(changed);
  const articles = (await repo.load(workspace)).articles;
  expect(articles.find((a) => a.id === first.id).content).toBe(
    template.content,
  );
  expect(articles.find((a) => a.id === second.id).content).toBe(
    template.content,
  );
  expect(await publishedItem(sampleWorkspace.slug, first.slug)).toEqual(
    publicBefore,
  );
  expect(await repo.revisions(first)).toEqual(revisionsBefore);
});
it('rejects stale template saves/deletes and prevents a deleted template from being recreated accidentally', async () => {
  const first = await repo.saveTemplate(input());
  const next = await repo.saveTemplate({ ...first, name: 'Updated' });
  await expect(repo.saveTemplate(first)).rejects.toThrow('changed');
  await expect(repo.removeTemplate(first)).rejects.toThrow('changed');
  await repo.removeTemplate(next);
  await expect(repo.saveTemplate(next)).rejects.toThrow('no longer available');
});
it('validates template metadata and refuses sample data operations against real workspace IDs', async () => {
  await expect(repo.saveTemplate({ ...input(), name: '  ' })).rejects.toThrow(
    'template name',
  );
  await expect(
    repo.saveTemplate({ ...input(), description: 'a'.repeat(501) }),
  ).rejects.toThrow('description');
  await expect(
    repo.saveTemplate({ ...input(), workspace_id: 'real-workspace' }),
  ).rejects.toThrow('sample workspace');
  await expect(repo.templates('real-workspace')).rejects.toThrow(
    'sample workspace',
  );
  const saved = await repo.saveTemplate(input());
  await expect(
    repo.removeTemplate({ ...saved, workspace_id: 'real-workspace' }),
  ).rejects.toThrow('sample workspace');
});
it('upgrades old sample storage without seeding templates into articles or publications', async () => {
  const before = await repo.load(workspace);
  const publications = await publishedList(sampleWorkspace.slug);
  const { templates: unused, ...old } = before;
  localStorage.setItem('content-studio-sample-v1', JSON.stringify(old));
  expect(await repo.templates(workspace)).toEqual([]);
  expect((await repo.load(workspace)).articles).toEqual(before.articles);
  expect(await publishedList(sampleWorkspace.slug)).toEqual(publications);
});
