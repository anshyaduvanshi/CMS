import DOMPurify from 'dompurify';

export const templates = [
  {
    id: 'blank',
    name: 'Blank article',
    description: 'A fresh start for any kind of content.',
    content: '<p></p>',
  },
  {
    id: 'blog',
    name: 'Blog Post',
    description: 'Share ideas, stories and company updates.',
    content:
      '<h2>The big idea</h2><p>Introduce your topic and why it matters.</p><h2>A closer look</h2><p>Develop your story with useful examples.</p><h2>What comes next</h2><p>Leave readers with a clear takeaway.</p>',
  },
  {
    id: 'setup',
    name: 'Setup Guide',
    description: 'Take readers from first step to success.',
    content:
      '<h2>Before you begin</h2><ul><li>List what your reader needs.</li></ul><h2>Set it up</h2><ol><li>Describe the first step.</li><li>Describe the next step.</li></ol><h2>Check your setup</h2><p>Explain how to confirm everything is working.</p>',
  },
  {
    id: 'troubleshooting',
    name: 'Troubleshooting Guide',
    description: 'Turn a common problem into a clear solution.',
    content:
      '<h2>The problem</h2><p>Describe the symptoms.</p><h2>Possible causes</h2><ul><li>Explain a likely cause.</li></ul><h2>How to fix it</h2><ol><li>Describe the solution.</li></ol><h2>Still need help?</h2><p>Explain the next step.</p>',
  },
  {
    id: 'faq',
    name: 'FAQ',
    description: 'Give common questions a useful answer.',
    content:
      '<h2>What is the most common question?</h2><p>Write a concise answer.</p><h2>What else should readers know?</h2><p>Add helpful details or a related link.</p>',
  },
  {
    id: 'release-notes',
    name: 'Release Notes',
    description: 'Explain what changed and how to upgrade.',
    content:
      '<h2>Release overview</h2><p>Add the version, release date and a short summary.</p><h2>New features</h2><ul><li>Describe a new capability.</li></ul><h2>Improvements and fixes</h2><ul><li>Explain the changes readers should know about.</li></ul><h2>Upgrade instructions</h2><p>Include any required actions and compatibility notes.</p><h2>Known issues</h2><p>List limitations and available workarounds.</p>',
  },
  {
    id: 'api-documentation',
    name: 'API Documentation',
    description: 'Document an endpoint with requests, responses and errors.',
    content:
      '<h2>Overview</h2><p>Describe the endpoint and its purpose.</p><h2>Authentication</h2><p>Explain the required access. Never include real credentials.</p><h2>Request</h2><p>Add the HTTP method, path and parameters.</p><pre><code>GET /v1/resources</code></pre><h2>Response</h2><p>Describe the returned fields and include an example.</p><pre><code>{ "items": [] }</code></pre><h2>Errors</h2><p>List status codes and how to resolve each error.</p><h2>Limits and pagination</h2><p>Explain request limits and how to retrieve additional results.</p>',
  },
];
export function validateTemplate(template) {
  if (!template.name.trim() || template.name.length > 200)
    throw new Error('Add a template name of 1–200 characters.');
  if (template.description.length > 500)
    throw new Error('Keep the template description under 500 characters.');
  if (template.content.length > 1000000)
    throw new Error(
      'This template is too large. Keep images in the media library.',
    );
}
export function slugify(value) {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 160)
    .replace(/-$/, '');
}
export function articleSlug(slug, title) {
  return (
    slugify(slug || '') ||
    slugify(title || '') ||
    `article-${crypto.randomUUID()}`
  );
}
export function safeVideoUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : '';
  } catch {
    return '';
  }
}
export function sanitize(html) {
  const clean = DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: [
      'p',
      'br',
      'h1',
      'h2',
      'h3',
      'h4',
      'ul',
      'ol',
      'li',
      'strong',
      'em',
      's',
      'u',
      'blockquote',
      'pre',
      'code',
      'a',
      'img',
      'hr',
      'video',
      'source',
    ],
    ALLOWED_ATTR: [
      'href',
      'src',
      'alt',
      'title',
      'width',
      'height',
      'controls',
      'preload',
      'playsinline',
      'type',
    ],
    ALLOW_DATA_ATTR: false,
  });
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  for (const video of doc.querySelectorAll('video')) {
    if (video.hasAttribute('src')) {
      const src = safeVideoUrl(video.getAttribute('src'));
      if (!src) {
        video.remove();
        continue;
      }
      video.setAttribute('src', src);
    }
    for (const source of video.querySelectorAll('source')) {
      const src = safeVideoUrl(source.getAttribute('src'));
      if (!src) source.remove();
      else source.setAttribute('src', src);
    }
    if (!video.hasAttribute('src') && !video.querySelector('source')) {
      video.remove();
      continue;
    }
    video.setAttribute('controls', '');
    video.setAttribute('preload', 'none');
    video.setAttribute('playsinline', '');
  }
  return doc.body.innerHTML;
}
export function validateArticle(article) {
  if (
    article.tags &&
    (!Array.isArray(article.tags) ||
      article.tags.length > 20 ||
      article.tags.some(
        (t) => typeof t !== 'string' || !t.trim() || t.length > 60,
      ))
  )
    throw new Error('Use at most 20 tags, with 1 to 60 characters each.');
  if (!article.title.trim() || article.title.length > 200)
    throw new Error('Add a title of 1–200 characters.');
  if (
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(article.slug) ||
    article.slug.length > 160
  )
    throw new Error(
      'Use a slug with lowercase letters, numbers and single hyphens.',
    );
  if (!article.author.trim() || article.author.length > 120)
    throw new Error('Add an author of 1–120 characters.');
  if (article.summary.length > 500)
    throw new Error('Keep the summary under 500 characters.');
  if (article.content.length > 1000000)
    throw new Error(
      'This article is too large. Keep images in the media library.',
    );
  if (article.status === 'published' && /cms-private/i.test(article.content))
    throw new Error('Remove private media before publishing.');
}
export async function validateImage(file) {
  const types = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!types.includes(file.type))
    throw new Error(
      'Choose a PNG, JPEG, WebP or GIF image. SVG files are not allowed.',
    );
  if (!file.size || file.size > 5 * 1024 * 1024)
    throw new Error('Images must be between 1 byte and 5 MB.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  const matches = {
    'image/png':
      bytes[0] === 137 &&
      ascii(1, 4) === 'PNG' &&
      bytes[4] === 13 &&
      bytes[5] === 10 &&
      bytes[6] === 26 &&
      bytes[7] === 10,
    'image/jpeg': bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    'image/gif': ['GIF87a', 'GIF89a'].includes(ascii(0, 6)),
    'image/webp': ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP',
  };
  if (!matches[file.type])
    throw new Error('The file contents do not match its image type.');
}
export function newArticle(workspaceId, template = templates[0]) {
  return {
    workspace_id: workspaceId,
    title: '',
    slug: '',
    summary: '',
    category_id: '',
    content: sanitize(template.content),
    author: '',
    status: 'draft',
  };
}
