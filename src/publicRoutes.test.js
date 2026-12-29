import { expect, it } from 'vitest';
import {
  publicWorkspaceSlug,
  websiteBase,
  isCleanPublicPath,
  normalizePublicPath,
} from './publicRoutes';
it('uses clean company routes and keeps unrelated workspaces isolated', () => {
  expect(websiteBase(publicWorkspaceSlug)).toBe('/knowledge-base');
  expect(websiteBase(publicWorkspaceSlug, { siteType: 'blog' })).toBe('/blog');
  expect(websiteBase('another-company')).toBe('/kb/another-company');
  expect(isCleanPublicPath('/blogger')).toBe(false);
  expect(isCleanPublicPath('/knowledge-base/search')).toBe(true);
});
it('preserves legacy deep links, search queries and anchors', () => {
  expect(
    normalizePublicPath(
      `/kb/${publicWorkspaceSlug}/article/invoices?from=email#section-2`,
      publicWorkspaceSlug,
      {},
    ),
  ).toBe('/knowledge-base/article/invoices?from=email#section-2');
  expect(
    normalizePublicPath(
      '/knowledge-base/search?q=invoice&page=2',
      publicWorkspaceSlug,
      { siteType: 'blog' },
    ),
  ).toBe('/blog/search?q=invoice&page=2');
  expect(
    normalizePublicPath(
      '/kb/another-company/article/invoices',
      'another-company',
      {},
    ),
  ).toBe('/kb/another-company/article/invoices');
});
