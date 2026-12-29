import { beforeEach, expect, it } from 'vitest';
import { repository, sampleWorkspace, publishedItem } from './data';
import {
  websiteRepository,
  defaultConfig,
  kbPublic,
  cleanConfig,
  safeCss,
  safeUrl,
  localList,
} from './kb';
const workspace = sampleWorkspace;
const service = websiteRepository(true);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
it('keeps website drafts separate from live snapshots and headless publications', async () => {
  let site = await service.load(workspace);
  const config = defaultConfig('My help center');
  site = await service.save(workspace, site, config, 'draft');
  expect(await kbPublic.site(workspace.slug)).toBeNull();
  site = await service.save(workspace, site, config, 'publish');
  config.heading = 'Unpublished change';
  site = await service.save(workspace, site, config, 'draft');
  expect((await kbPublic.site(workspace.slug)).config.heading).toBe(
    'How can we help you?',
  );
  await expect(
    service.save(workspace, { ...site, revision: 1 }, config, 'publish'),
  ).rejects.toThrow('STALE_EDIT');
  await service.save(workspace, site, config, 'unpublish');
  expect(await kbPublic.site(workspace.slug)).toBeNull();
  expect(
    await publishedItem(workspace.slug, 'welcome-to-zapbills'),
  ).toBeTruthy();
});
it('never exposes sample content through a different workspace and never publishes drafts automatically', async () => {
  await expect(service.load({ id: 'foreign' })).rejects.toThrow(
    'sample workspace',
  );
  await service.save(
    workspace,
    await service.load(workspace),
    defaultConfig(),
    'publish',
  );
  expect((await kbPublic.list(workspace.slug)).total).toBe(2);
  expect((await kbPublic.list('foreign')).total).toBe(0);
  expect(
    await kbPublic.article(workspace.slug, 'manage-subscriptions'),
  ).toBeNull();
});
it('article draft tags remain hidden until published', async () => {
  await service.save(
    workspace,
    await service.load(workspace),
    defaultConfig(),
    'publish',
  );
  const repo = repository(true);
  const article = (await repo.load(workspace.id)).articles[0];
  const draft = await repo.save({ ...article, tags: ['newtag'] }, 'draft');
  expect((await kbPublic.list(workspace.slug, { query: 'newtag' })).total).toBe(
    0,
  );
  await repo.save(draft, 'publish');
  expect((await kbPublic.list(workspace.slug, { query: 'newtag' })).total).toBe(
    1,
  );
});
it('restores a legacy sample revision with no tags', async () => {
  const repo = repository(true);
  const article = (await repo.load(workspace.id)).articles[0];
  const state = JSON.parse(localStorage.getItem('content-studio-sample-v1'));
  delete state.revisions.find((r) => r.article_id === article.id).snapshot.tags;
  localStorage.setItem('content-studio-sample-v1', JSON.stringify(state));
  const changed = await repo.save({ ...article, tags: ['newtag'] }, 'draft');
  expect((await repo.restore(changed, 1)).tags).toEqual([]);
});
it('sanitizes URLs, theme settings and network-capable CSS', () => {
  expect(safeUrl('javascript:alert(1)')).toBe('');
  expect(safeUrl('//evil.test')).toBe('');
  expect(safeUrl('https://example.com')).toBeTruthy();
  expect(safeCss('@import "https://evil.test";')).toBe('');
  expect(safeCss('.kb-root{background:url(https://evil.test)}')).toBe('');
  expect(safeCss('.kb-card{border-radius:20px}')).toContain('20px');
  const config = cleanConfig({
    primary: 'red;display:none',
    fontSize: 999,
    theme: 'other',
    navigation: [{ label: 'Bad', url: 'javascript:alert(1)' }],
    sections: [],
  });
  expect(config.primary).toBe('#2563eb');
  expect(config.fontSize).toBe(22);
  expect(config.navigation).toEqual([]);
  expect(
    cleanConfig({ navigation: [null], sections: [null, { type: 'toString' }] })
      .sections,
  ).toEqual([]);
  expect(
    safeCss('.kb-root{background:image-set("https://example.com/pixel")}'),
  ).toBe('');
});
it('records one feedback vote per browser session and provides real sample aggregates', async () => {
  await service.save(
    workspace,
    await service.load(workspace),
    defaultConfig(),
    'publish',
  );
  expect(await kbPublic.event(workspace.slug, 'helpful', 'sample-1')).toBe(
    true,
  );
  expect(await kbPublic.event(workspace.slug, 'unhelpful', 'sample-1')).toBe(
    false,
  );
  expect((await service.analytics(workspace))[0].count).toBe(1);
});
it('searches all relevant published fields with title relevance and pagination', () => {
  const articles = [
    {
      id: '1',
      title: 'Guide',
      summary: '',
      content: '<p>billing</p>',
      tags: ['setup'],
      published_at: '2020-01-01',
    },
    {
      id: '2',
      title: 'Billing guide',
      summary: '',
      content: '',
      tags: [],
      published_at: '2020-01-01',
    },
  ];
  expect(localList(articles, { query: 'billing', limit: 1 }).items[0].id).toBe(
    '2',
  );
  expect(localList(articles, { query: 'setup' }).total).toBe(1);
});
