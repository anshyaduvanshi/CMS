import { configured, sampleWorkspace } from './data';

// One company per deployment. Other workspaces keep their existing /kb URLs.
export const publicWorkspaceSlug =
  import.meta.env.VITE_PUBLIC_WORKSPACE_SLUG ||
  (configured ? 'recall-ai' : sampleWorkspace.slug);
export function websiteBase(slug, config = {}) {
  return slug === publicWorkspaceSlug
    ? config.siteType === 'blog'
      ? '/blog'
      : '/knowledge-base'
    : `/kb/${slug}`;
}
export function isCleanPublicPath(path) {
  return /^\/(knowledge-base|blog)(\/|$)/.test(path);
}
export function normalizePublicPath(path, slug, config) {
  const base = websiteBase(slug, config);
  const legacy = `/kb/${slug}`;
  const url = new URL(path, 'https://preview.invalid');
  let pathname = url.pathname;
  if (pathname === legacy || pathname.startsWith(legacy + '/'))
    pathname = base + pathname.slice(legacy.length);
  else if (slug === publicWorkspaceSlug && isCleanPublicPath(pathname))
    pathname = pathname.replace(/^\/(knowledge-base|blog)/, base);
  return pathname + url.search + url.hash;
}
