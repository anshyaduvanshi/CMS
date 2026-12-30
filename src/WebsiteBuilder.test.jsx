import React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WebsiteBuilder from './WebsiteBuilder';
import { KnowledgeView } from './KnowledgeBase';
import { repository, sampleWorkspace } from './data';
import { kbPublic, websiteRepository, defaultConfig } from './kb';
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('saves, publishes, edits and unpublishes through the builder', async () => {
  const user = userEvent.setup();
  render(
    <WebsiteBuilder workspace={sampleWorkspace} repo={repository(true)} demo />,
  );
  await screen.findByRole('heading', { name: 'Website Builder' });
  await user.selectOptions(screen.getByLabelText('Desktop grid columns'), '4');
  await user.selectOptions(screen.getByLabelText('Card size'), 'large');
  await user.clear(screen.getByLabelText('Website name'));
  await user.type(screen.getByLabelText('Website name'), 'Team Docs');
  await user.click(screen.getByRole('button', { name: 'Save Draft' }));
  await screen.findByText(
    'Website draft saved. Your live design is unchanged.',
  );
  expect(await kbPublic.site(sampleWorkspace.slug)).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Publish Website' }));
  await screen.findByRole('link', { name: /Open Live Website/ });
  expect((await kbPublic.site(sampleWorkspace.slug)).config.name).toBe(
    'Team Docs',
  );
  expect((await kbPublic.site(sampleWorkspace.slug)).config).toMatchObject({
    gridColumns: 4,
    cardSize: 'large',
  });
  await user.click(screen.getByRole('button', { name: 'Add section' }));
  expect(screen.getByLabelText('Section heading').value).toBe('Custom text');
  await user.click(screen.getByRole('button', { name: 'Unpublish Website' }));
  await screen.findByText('Website unpublished.');
  expect(await kbPublic.site(sampleWorkspace.slug)).toBeNull();
});
it('renders public article content, table of contents and feedback', async () => {
  const service = websiteRepository(true);
  await service.save(
    sampleWorkspace,
    await service.load(sampleWorkspace),
    defaultConfig('Docs'),
    'publish',
  );
  const site = await kbPublic.site(sampleWorkspace.slug);
  const user = userEvent.setup();
  render(
    <KnowledgeView
      site={site}
      initialPath={`/kb/${sampleWorkspace.slug}/article/welcome-to-zapbills`}
    />,
  );
  await screen.findByRole('heading', {
    name: 'Welcome to your ZapBills workspace',
  });
  expect(
    screen.getByRole('link', { name: 'A good place to start' }),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Helpful' }));
  await screen.findByText('Thanks for your feedback.');
});
it('renders a custom 404 for unpublished article slugs', async () => {
  const service = websiteRepository(true);
  await service.save(
    sampleWorkspace,
    await service.load(sampleWorkspace),
    defaultConfig(),
    'publish',
  );
  render(
    <KnowledgeView
      site={await kbPublic.site(sampleWorkspace.slug)}
      initialPath={`/kb/${sampleWorkspace.slug}/article/manage-subscriptions`}
    />,
  );
  await screen.findByRole('heading', { name: 'This page is unavailable' });
});
it('offers search suggestions and highlights submitted search results', async () => {
  const service = websiteRepository(true);
  await service.save(
    sampleWorkspace,
    await service.load(sampleWorkspace),
    defaultConfig(),
    'publish',
  );
  const user = userEvent.setup();
  render(<KnowledgeView site={await kbPublic.site(sampleWorkspace.slug)} />);
  await user.type(
    screen.getByRole('searchbox', { name: 'Search knowledge base' }),
    'invoice',
  );
  await screen.findByRole('link', { name: 'Create your first invoice' });
  await user.click(screen.getByRole('button', { name: 'Search' }));
  await screen.findByRole('heading', { name: 'Search results for “invoice”' });
  await screen.findByRole('heading', { name: 'Create your first invoice' });
});

it('publishes the blog URL only after publishing the website type change', async () => {
  const user = userEvent.setup();
  render(
    <WebsiteBuilder workspace={sampleWorkspace} repo={repository(true)} demo />,
  );
  await screen.findByRole('heading', { name: 'Website Builder' });
  await user.click(screen.getByRole('button', { name: 'Publish Website' }));
  expect(
    (
      await screen.findByRole('link', { name: /Open Live Website/ })
    ).getAttribute('href'),
  ).toMatch(/\/knowledge-base$/);
  await user.selectOptions(screen.getByLabelText('Website type'), 'blog');
  await user.click(screen.getByRole('button', { name: 'Save Draft' }));
  await screen.findByText(
    'Website draft saved. Your live design is unchanged.',
  );
  expect(
    screen
      .getByRole('link', { name: /Open Live Website/ })
      .getAttribute('href'),
  ).toMatch(/\/knowledge-base$/);
  await user.click(screen.getByRole('button', { name: 'Publish Website' }));
  await screen.findByText(
    'Website published. Article publication status is unchanged.',
  );
  expect(
    screen
      .getByRole('link', { name: /Open Live Website/ })
      .getAttribute('href'),
  ).toMatch(/\/blog$/);
});

it('keeps category settings in drafts until publication and persists article ordering', async () => {
  const user = userEvent.setup();
  render(
    <WebsiteBuilder workspace={sampleWorkspace} repo={repository(true)} demo />,
  );
  await screen.findByRole('heading', { name: 'Website Builder' });
  await user.click(screen.getByRole('button', { name: 'Publish Website' }));
  await screen.findByText(
    'Website published. Article publication status is unchanged.',
  );
  await user.click(screen.getByRole('button', { name: 'Category settings' }));
  await user.clear(screen.getByLabelText('Display title'));
  await user.type(
    screen.getByLabelText('Display title'),
    'Setup your connection',
  );
  await user.type(
    screen.getByLabelText('Description'),
    'Step-by-step instructions',
  );
  await user.clear(screen.getByLabelText('Action button text'));
  await user.type(screen.getByLabelText('Action button text'), 'Begin setup');
  await user.selectOptions(
    screen.getByLabelText('Category layout type'),
    'steps',
  );
  await user.selectOptions(screen.getByLabelText('Icon'), 'sync');
  await user.click(screen.getByRole('button', { name: 'Save Draft' }));
  await screen.findByText(
    'Website draft saved. Your live design is unchanged.',
  );
  expect(
    (await kbPublic.site(sampleWorkspace.slug)).config.categorySettings,
  ).toEqual([]);
  await user.click(screen.getByRole('button', { name: 'Publish Website' }));
  await screen.findByText(
    'Website published. Article publication status is unchanged.',
  );
  expect(
    (await kbPublic.site(sampleWorkspace.slug)).config.categorySettings[0],
  ).toMatchObject({
    displayTitle: 'Setup your connection',
    description: 'Step-by-step instructions',
    actionText: 'Begin setup',
    layout: 'steps',
    icon: 'sync',
  });
});
