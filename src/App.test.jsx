import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { repository, sampleWorkspace, publishedItem } from './data';
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('supports the sample article lifecycle through the editor UI', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Your content, at a glance.' });
  await user.click(screen.getByRole('button', { name: 'Create article' }));
  await user.click(
    await within(await screen.findByRole('dialog')).findByRole('button', {
      name: /Blog Post/,
    }),
  );
  await screen.findByRole('heading', { name: 'Create an article' });
  await user.type(screen.getByLabelText('Title'), 'A reusable company blog');
  expect(screen.getByLabelText('URL slug').value).toBe(
    'a-reusable-company-blog',
  );
  await user.type(screen.getByLabelText('Author'), 'Sample writer');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Draft saved. The public version has not changed.');
  await user.click(screen.getByRole('button', { name: 'Preview' }));
  expect(
    within(screen.getByRole('dialog')).getByRole('heading', {
      name: 'The big idea',
    }),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Close preview' }));
  await user.click(screen.getByRole('button', { name: 'Publish article' }));
  await screen.findByText(
    'Article published. Your website can now retrieve it.',
  );
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), 'An unpublished new title');
  expect(screen.getByLabelText('URL slug').value).toBe(
    'a-reusable-company-blog',
  );
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Draft saved. The public version has not changed.');
  expect(
    (await publishedItem(sampleWorkspace.slug, 'a-reusable-company-blog'))
      .title,
  ).toBe('A reusable company blog');
  await user.click(screen.getByRole('button', { name: 'Publish changes' }));
  await screen.findByText(
    'Article published. Your website can now retrieve it.',
  );
  expect(
    (await publishedItem(sampleWorkspace.slug, 'a-reusable-company-blog'))
      .title,
  ).toBe('An unpublished new title');
  await user.click(screen.getByRole('button', { name: 'Unpublish' }));
  await screen.findByText(
    'Article unpublished. It is no longer available through the public API.',
  );
  await user.click(screen.getByRole('button', { name: 'Back to articles' }));
  await user.click(
    screen.getByRole('button', { name: 'Delete An unpublished new title' }),
  );
  await screen.findByText('Article deleted.');
  expect(screen.queryByText('An unpublished new title')).toBeNull();
}, 20000);
it('manages categories and filters articles without changing other content', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Your content, at a glance.' });
  await user.click(screen.getByRole('button', { name: 'Categories' }));
  await user.type(screen.getByLabelText('New category'), 'Case studies');
  await user.click(screen.getByRole('button', { name: 'Add category' }));
  await screen.findByText('Category saved.');
  expect(screen.getByText('Case studies')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Rename Case studies' }));
  await user.clear(screen.getByLabelText('Rename category'));
  await user.type(screen.getByLabelText('Rename category'), 'Customer stories');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Customer stories');
  await user.click(
    screen.getByRole('button', { name: 'Delete Customer stories' }),
  );
  await screen.findByText('Category deleted.');
  await user.click(screen.getByRole('button', { name: /^Articles/ }));
  await user.type(screen.getByLabelText('Search articles'), 'invoice');
  expect(screen.getByText('Create your first invoice')).toBeTruthy();
  expect(screen.queryByText('Welcome to your ZapBills workspace')).toBeNull();
}, 20000);
it('normalizes a custom slug and regenerates a blank slug on save', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(
    await screen.findByRole('button', { name: 'Create article' }),
  );
  await user.click(
    await within(await screen.findByRole('dialog')).findByRole('button', {
      name: /Blank article/,
    }),
  );
  await user.type(await screen.findByLabelText('Title'), 'First Article');
  await user.clear(screen.getByLabelText('URL slug'));
  await user.type(screen.getByLabelText('URL slug'), ' My Custom URL!! ');
  await user.type(screen.getByLabelText('Author'), 'Editor');
  expect(screen.getByLabelText('URL slug').value).toBe('my-custom-url');
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), 'Updated Article');
  expect(screen.getByLabelText('URL slug').value).toBe('my-custom-url');
  await user.clear(screen.getByLabelText('URL slug'));
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Draft saved. The public version has not changed.');
  expect(screen.getByLabelText('URL slug').value).toBe('updated-article');
}, 20000);
it('example website lists publications and hides drafts', async () => {
  window.history.replaceState({}, '', '/example?workspace=zapbills-sample');
  render(<App />);
  await screen.findByRole('heading', {
    name: 'Welcome to your ZapBills workspace',
  });
  expect(
    screen.queryByText('A simpler way to manage subscriptions'),
  ).toBeNull();
});
it('stale UI saves retain local edits and report a conflict', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole('heading', { name: 'Your content, at a glance.' });
  await user.click(
    await screen.findByRole('button', {
      name: /^Welcome to your ZapBills workspace/,
    }),
  );
  await screen.findByLabelText('Title');
  const repo = repository(true);
  const record = (await repo.load(sampleWorkspace.id)).articles.find(
    (a) => a.id === 'sample-1',
  );
  await repo.save({ ...record, title: 'Another editor saved' });
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), 'My unsaved changes');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText(/STALE_EDIT/);
  expect(screen.getByLabelText('Title').value).toBe('My unsaved changes');
  expect(
    (await repo.load(sampleWorkspace.id)).articles.find(
      (a) => a.id === 'sample-1',
    ).title,
  ).toBe('Another editor saved');
}, 20000);
it('example article page shows the frozen publication while a new draft exists', async () => {
  const repo = repository(true);
  const a = (await repo.load(sampleWorkspace.id)).articles.find(
    (a) => a.id === 'sample-1',
  );
  await repo.save({
    ...a,
    title: 'Private draft title',
    content: '<p>Private draft body</p>',
  });
  window.history.replaceState(
    {},
    '',
    '/example?workspace=zapbills-sample&slug=welcome-to-zapbills',
  );
  render(<App />);
  await screen.findByRole('heading', {
    name: 'Welcome to your ZapBills workspace',
  });
  expect(screen.queryByText('Private draft title')).toBeNull();
  expect(screen.queryByText('Private draft body')).toBeNull();
});
it('duplicates and restores articles through the editor without changing live content', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(
    await screen.findByRole('button', {
      name: 'Duplicate Welcome to your ZapBills workspace',
    }),
  );
  await screen.findByText('Article duplicated as a draft.');
  expect(screen.getByLabelText('Title').value).toBe(
    'Welcome to your ZapBills workspace (copy)',
  );
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), 'A revised copy');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Draft saved. The public version has not changed.');
  await user.click(screen.getByRole('button', { name: 'Revision history' }));
  await user.click(
    await screen.findByRole('button', { name: 'Restore revision 1' }),
  );
  await screen.findByText(
    'Revision restored as a new draft. The public version has not changed.',
  );
  expect(screen.getByLabelText('Title').value).toBe(
    'Welcome to your ZapBills workspace (copy)',
  );
  expect(
    (await publishedItem(sampleWorkspace.slug, 'welcome-to-zapbills')).title,
  ).toBe('Welcome to your ZapBills workspace');
}, 20000);
it('combines category and unpublished-changes filters', async () => {
  const repo = repository(true);
  const a = (await repo.load(sampleWorkspace.id)).articles.find(
    (a) => a.id === 'sample-1',
  );
  await repo.save({ ...a, title: 'Changed welcome' });
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText('Changed welcome');
  await user.click(screen.getByRole('button', { name: /^Articles/ }));
  await user.click(screen.getByRole('button', { name: 'Unpublished changes' }));
  expect(screen.getByText('Changed welcome')).toBeTruthy();
  expect(screen.queryByText('Create your first invoice')).toBeNull();
  await user.selectOptions(screen.getByLabelText('Filter category'), 'billing');
  expect(screen.queryByText('Changed welcome')).toBeNull();
  expect(screen.getByText('0 matching articles')).toBeTruthy();
});
