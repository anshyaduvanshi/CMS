import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import TemplatesPage, { TemplateChooser } from './Templates';
import { repository, sampleWorkspace, publishedList } from './data';
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('manages workspace templates through the reused editor and makes an independent draft', async () => {
  const user = userEvent.setup();
  const repo = repository(true);
  render(<App />);
  await screen.findByRole('heading', { name: 'Your content, at a glance.' });
  await user.click(
    screen.getByRole('button', { name: 'Templates', exact: true }),
  );
  await screen.findByText(/No workspace templates yet/);
  await user.click(
    screen.getByRole('button', { name: 'Customize Setup Guide' }),
  );
  await screen.findByRole('heading', { name: 'Create a template' });
  expect(screen.queryByRole('button', { name: 'Publish article' })).toBeNull();
  expect(screen.queryByLabelText('URL slug')).toBeNull();
  await user.clear(screen.getByLabelText('Template name'));
  await user.type(screen.getByLabelText('Template name'), 'Team onboarding');
  await user.click(screen.getByRole('button', { name: 'Preview' }));
  expect(
    within(screen.getByRole('dialog', { name: 'Template preview' })).getByText(
      'Before you begin',
    ),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Close preview' }));
  await user.click(screen.getByRole('button', { name: 'Save template' }));
  await screen.findByText('Template saved. Existing articles are unchanged.');
  await user.click(screen.getByRole('button', { name: 'Back to templates' }));
  await user.click(
    await screen.findByRole('button', { name: 'Duplicate Team onboarding' }),
  );
  await screen.findByText(
    'Template duplicated. Existing articles are unchanged.',
  );
  expect(screen.getByLabelText('Template name').value).toBe(
    'Team onboarding (copy)',
  );
  await user.click(screen.getByRole('button', { name: 'Back to templates' }));
  await user.click(
    await screen.findByRole('button', { name: 'Edit Team onboarding' }),
  );
  await user.clear(screen.getByLabelText('Description'));
  await user.type(screen.getByLabelText('Description'), 'Our updated process');
  await user.click(screen.getByRole('button', { name: 'Save template' }));
  await screen.findByText('Template saved. Existing articles are unchanged.');
  await user.click(screen.getByRole('button', { name: 'Back to templates' }));
  await user.click(
    await screen.findByRole('button', { name: 'Preview Team onboarding' }),
  );
  expect(
    within(screen.getByRole('dialog')).getByText('Our updated process'),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Close preview' }));
  await user.click(screen.getByRole('button', { name: 'Overview' }));
  await user.click(
    await screen.findByRole('button', { name: 'Create article' }),
  );
  await user.click(
    await within(await screen.findByRole('dialog')).findByRole('button', {
      name: /^Team onboarding\s*Our updated process/,
    }),
  );
  await screen.findByRole('heading', { name: 'Create an article' });
  expect(
    screen.getByRole('textbox', { name: 'Article content' }).textContent,
  ).toContain('Before you begin');
  await user.type(screen.getByLabelText('Title'), 'Independent onboarding');
  await user.type(screen.getByLabelText('Author'), 'Editor');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await screen.findByText('Draft saved. The public version has not changed.');
  const article = (await repo.load(sampleWorkspace.id)).articles.find(
    (a) => a.title === 'Independent onboarding',
  );
  expect(article.status).toBe('draft');
  expect(
    (await publishedList(sampleWorkspace.slug)).some(
      (a) => a.id === article.id,
    ),
  ).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Back to articles' }));
  await user.click(
    screen.getByRole('button', { name: 'Templates', exact: true }),
  );
  await user.click(
    await screen.findByRole('button', { name: 'Delete Team onboarding' }),
  );
  await screen.findByText('Template deleted. Existing articles are unchanged.');
  expect(
    (await repo.load(sampleWorkspace.id)).articles.find(
      (a) => a.id === article.id,
    ).content,
  ).toBe(article.content);
}, 30000);
it('keeps blank/starter choices available when workspace template loading fails', async () => {
  const onChoose = vi.fn();
  const repo = {
    templates: vi
      .fn()
      .mockRejectedValue(new Error('Template migration required')),
  };
  const user = userEvent.setup();
  render(
    <TemplateChooser
      repo={repo}
      workspace={sampleWorkspace}
      onChoose={onChoose}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: /Blank article/ }));
  expect(onChoose.mock.calls[0][0].id).toBe('blank');
  expect(screen.getByRole('button', { name: /Release Notes/ })).toBeTruthy();
  expect(
    screen.getByRole('button', { name: /API Documentation/ }),
  ).toBeTruthy();
});
it('clears old workspace templates while switching and ignores delayed prior results', async () => {
  let resolveA;
  const repo = {
    templates: vi.fn((id) =>
      id === 'a'
        ? new Promise((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve([
            { id: 'b1', name: 'B template', description: '', content: '' },
          ]),
    ),
  };
  const view = render(
    <TemplateChooser
      repo={repo}
      workspace={{ id: 'a' }}
      onChoose={() => {}}
      onClose={() => {}}
    />,
  );
  view.rerender(
    <TemplateChooser
      repo={repo}
      workspace={{ id: 'b' }}
      onChoose={() => {}}
      onClose={() => {}}
    />,
  );
  await screen.findByRole('button', { name: 'B template' });
  resolveA([
    { id: 'a1', name: 'A private template', description: '', content: '' },
  ]);
  await Promise.resolve();
  expect(screen.queryByText('A private template')).toBeNull();
});
it('disables template management for an unauthorized UI role', async () => {
  const repo = { templates: vi.fn().mockResolvedValue([]) };
  render(
    <TemplatesPage
      repo={repo}
      workspace={{ ...sampleWorkspace, role: 'viewer' }}
      run={() => {}}
      onEdit={() => {}}
      onChoose={() => {}}
    />,
  );
  await screen.findByText(/No workspace templates yet/);
  expect(screen.getByRole('button', { name: 'Create template' }).disabled).toBe(
    true,
  );
  expect(
    screen.getByRole('button', { name: 'Customize Setup Guide' }).disabled,
  ).toBe(true);
});
