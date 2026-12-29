import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  render,
  screen,
  cleanup,
  within,
  fireEvent,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KnowledgeView } from './KnowledgeBase';
import { defaultConfig } from './kb';
import { sampleWorkspace } from './data';
import {
  cleanCategorySettings,
  loadCategoryArticles,
} from './categorySettings';
import { sanitize } from './content';
afterEach(cleanup);
function fixture(layout = 'steps') {
  const items = [
    {
      id: 'a',
      slug: 'first',
      title: 'First guide',
      summary: 'First summary',
      category: 'Connectors',
      category_slug: 'connectors',
      content:
        '<p>Complete first answer</p><img src="https://example.com/screen.png" alt="Setup screenshot"><video src="https://example.com/guide.mp4"></video>',
      published_at: '2025-01-01',
      updated_at: '2025-01-01',
    },
    {
      id: 'b',
      slug: 'second',
      title: 'Second guide',
      summary: 'Second summary',
      category: 'Connectors',
      category_slug: 'connectors',
      content: '<p>Complete second answer</p>',
      published_at: '2025-01-02',
      updated_at: '2025-01-02',
    },
  ];
  const config = {
    ...defaultConfig('Test docs'),
    categorySettings: [
      {
        categoryName: 'Connectors',
        displayTitle: 'Connect your account',
        description: 'Follow these setup instructions.',
        actionText: 'Start setup',
        icon: 'sync',
        layout,
        articleOrder: ['b', 'a'],
      },
    ],
  };
  const site = {
    slug: sampleWorkspace.slug,
    config,
    categories: [{ slug: 'connectors', name: 'Connectors', count: 2 }],
  };
  const api = {
    list: vi.fn(async () => ({ items, total: 2 })),
    article: vi.fn(async (_, slug) => items.find((a) => a.slug === slug)),
    event: vi.fn(async () => false),
  };
  return { site, api };
}
it('renders dynamic clickable category cards without counts', async () => {
  const { site, api } = fixture();
  render(<KnowledgeView site={site} api={api} />);
  const card = screen.getByRole('link', {
    name: /Connect your account.*Start setup/,
  });
  expect(card.getAttribute('href')).toBe('/knowledge-base/category/connectors');
  expect(
    within(card).getByText('Follow these setup instructions.'),
  ).toBeTruthy();
  expect(card.textContent).not.toMatch(/articles|2/);
  await userEvent.click(card);
  await screen.findByRole('heading', {
    name: 'Connect your account',
    level: 1,
  });
  const steps = document.querySelectorAll('.kb-step-card');
  expect(steps[0].textContent).toContain('Second guide');
  expect(steps[1].textContent).toContain('First guide');
});
it('uses configured same-category previous/next steps and complete media content', async () => {
  const { site, api } = fixture();
  render(
    <KnowledgeView
      site={site}
      api={api}
      initialPath="/knowledge-base/article/first"
    />,
  );
  await screen.findByText('Complete first answer');
  expect(screen.getByAltText('Setup screenshot')).toBeTruthy();
  expect(document.querySelector('video').getAttribute('src')).toBe(
    'https://example.com/guide.mp4',
  );
  const nav = screen.getByRole('navigation', { name: 'Article navigation' });
  expect(
    await within(nav).findByRole('link', {
      name: /Previous step: Second guide/,
    }),
  ).toBeTruthy();
  expect(within(nav).queryByRole('link', { name: /Next step/ })).toBeNull();
});
it('expands full FAQ answers in place without navigating', async () => {
  const { site, api } = fixture('faq');
  const navigate = vi.fn();
  render(
    <KnowledgeView
      site={site}
      api={api}
      initialPath="/knowledge-base/category/connectors"
      onNavigate={navigate}
    />,
  );
  const question = await screen.findByText('First guide', {
    selector: 'summary',
  });
  expect(api.article).not.toHaveBeenCalled();
  await userEvent.click(question);
  // Explicit toggle dispatch keeps this test independent of jsdom toggle scheduling.
  fireEvent(question.parentElement, new Event('toggle'));
  await screen.findByText('Complete first answer');
  expect(navigate).not.toHaveBeenCalled();
  expect(document.querySelector('video')).toBeTruthy();
});
it('loads and orders steps across API pages without discarding later articles', async () => {
  const api = {
    list: vi.fn(async (_, { offset }) => ({
      total: 51,
      items: Array.from({ length: offset === 0 ? 50 : 1 }, (_, n) => ({
        id: String(offset + n),
        published_at: '2025-01-01',
      })),
    })),
  };
  const rows = await loadCategoryArticles(api, 'company', 'category', [
    '50',
    '0',
  ]);
  expect(rows).toHaveLength(51);
  expect(rows[0].id).toBe('50');
  expect(api.list).toHaveBeenCalledTimes(2);
});
it('validates category options and strips unsafe video embeds', () => {
  expect(
    cleanCategorySettings([
      {
        categoryName: 'Test',
        icon: '<script>',
        layout: 'invalid',
        articleOrder: ['a', 'a', null],
        displayOrder: -5,
      },
    ])[0],
  ).toMatchObject({
    icon: 'book',
    layout: 'articles',
    articleOrder: ['a'],
    displayOrder: 0,
  });
  const html = sanitize(
    '<video src="https://example.com/a.mp4" autoplay onerror="alert(1)"></video><video src="javascript:alert(1)"></video><iframe src="https://bad.example"></iframe>',
  );
  expect(html).toContain('controls');
  expect(html).not.toMatch(/autoplay|onerror|javascript|iframe/);
});
