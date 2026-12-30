// Optional local Chromium smoke test. Uses an isolated sample-mode production build;
// no Supabase credentials, account or hosted database is used.
import { build, preview } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const candidates = [
  process.env.KB_TEST_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);
let executable;
for (const candidate of candidates) {
  try {
    await access(candidate);
    executable = candidate;
    break;
  } catch {}
}
if (!executable)
  throw new Error('Install Chromium or set KB_TEST_BROWSER to its executable.');
const profile = await mkdtemp(path.join(tmpdir(), 'cms-kb-browser-'));
const outDir = path.join(profile, 'site');
const headers = Object.fromEntries(
  (await readFile('public/_headers', 'utf8'))
    .split('\n')
    .filter((line) => line.startsWith('  '))
    .map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    }),
);
const config = {
  configFile: false,
  envDir: false,
  plugins: [react()],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
    'import.meta.env.VITE_CMS_HOSTNAME': '""',
    'import.meta.env.VITE_PUBLIC_WORKSPACE_SLUG': '""',
  },
  build: { outDir, emptyOutDir: false, chunkSizeWarningLimit: 1500 },
  preview: { host: '127.0.0.1', port: 4183, strictPort: true, headers },
};
await build(config);
const server = await preview(config);
const browser = spawn(
  executable,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore', windowsHide: true },
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let socket;
const pending = new Map();
let id = 0;
const exceptions = [];
try {
  let target;
  for (let i = 0; i < 80; i++) {
    try {
      const [port] = (
        await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')
      ).split('\n');
      target = (
        await (
          await fetch(`http://127.0.0.1:${Number(port)}/json/list`, {
            signal: AbortSignal.timeout(700),
          })
        ).json()
      ).find((t) => t.type === 'page');
      if (target) break;
    } catch {}
    await delay(250);
  }
  assert.ok(target, 'Chromium debugging endpoint must start');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const key = ++id;
      pending.set(key, { resolve, reject });
      socket.send(JSON.stringify({ id: key, method, params }));
    });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const task = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) task.reject(new Error(message.error.message));
      else task.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(
        message.params.exceptionDetails.exception?.description ||
          message.params.exceptionDetails.text,
      );
    } else if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const local =
        request.url.startsWith('http://127.0.0.1:4183/') ||
        /^(data:|blob:|about:)/.test(request.url);
      void send(
        local ? 'Fetch.continueRequest' : 'Fetch.failRequest',
        local ? { requestId } : { requestId, errorReason: 'BlockedByClient' },
      );
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result?.value;
  };
  const wait = async (expression) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await delay(200);
    }
    console.error(
      'Sample-page diagnostic:',
      await evaluate(
        "({url:location.href,search:document.querySelector('.kb-search')?.outerHTML,errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent)})",
      ),
    );
    throw new Error(`Browser condition timed out: ${expression}`);
  };
  const click = (label) =>
    evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`,
    );
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: 'http://127.0.0.1:4183/' });
  await wait(
    "document.querySelector('.page-heading h1')?.textContent.includes('at a glance')",
  );
  await click('Website Builder');
  await wait(
    "document.querySelector('iframe')?.contentDocument?.querySelector('.kb-hero h1')?.textContent==='How can we help you?'",
  );
  assert.equal(
    await evaluate("document.querySelector('iframe').contentWindow.innerWidth"),
    1200,
  );
  const previewColumns = () =>
    evaluate(
      "(()=>{const f=document.querySelector('iframe'); return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.kb-section-categories .kb-cards')).gridTemplateColumns.split(' ').length;})()",
    );
  assert.equal(await previewColumns(), 3);
  await evaluate(
    "(()=>{const select=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith('New section')).querySelector('select'); select.value='popular'; select.dispatchEvent(new Event('change',{bubbles:true}));})()",
  );
  await click('Add section');
  await wait(
    "document.querySelector('iframe').contentDocument.querySelector('.kb-section-pair')!==null",
  );
  assert.equal(
    await evaluate(
      "(()=>{const f=document.querySelector('iframe');return f.contentWindow.getComputedStyle(f.contentDocument.querySelector('.kb-section-pair')).gridTemplateColumns.split(' ').length;})()",
    ),
    2,
  );
  await click('Tablet');
  await wait("document.querySelector('iframe').contentWindow.innerWidth===768");
  assert.equal(await previewColumns(), 2);
  await click('Mobile');
  await wait("document.querySelector('iframe').contentWindow.innerWidth===390");
  assert.equal(await previewColumns(), 1);
  await click('Desktop');
  await wait(
    "document.querySelector('iframe').contentWindow.innerWidth===1200",
  );
  console.log(
    'PASS real-browser iframe renders at desktop, tablet and mobile widths',
  );
  await click('Category settings');
  await evaluate(
    "(()=>{const input=[...document.querySelectorAll('.wb-settings label')].find(l=>l.textContent.startsWith('Display title')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Setup guide');input.dispatchEvent(new Event('input',{bubbles:true}));})()",
  );
  await evaluate(
    "(()=>{const select=[...document.querySelectorAll('.wb-settings label')].find(l=>l.textContent.startsWith('Category layout type')).querySelector('select');select.value='steps';select.dispatchEvent(new Event('change',{bubbles:true}));})()",
  );
  await wait(
    "[...document.querySelector('iframe').contentDocument.querySelectorAll('.kb-section-categories h3')].some(e=>e.textContent==='Setup guide')",
  );
  await click('Header & hero');
  await evaluate(
    `(()=>{const input=[...document.querySelectorAll('.wb-settings label')].find(l=>l.textContent.startsWith('Homepage heading')).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Browser-tested help center');input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  await wait(
    "document.querySelector('iframe').contentDocument.querySelector('.kb-hero h1').textContent==='Browser-tested help center'",
  );
  await evaluate(
    `document.querySelector('iframe').contentDocument.querySelector('.kb-card').click()`,
  );
  await wait(
    "document.querySelector('iframe').contentDocument.querySelector('.kb-inner-page')!==null",
  );
  console.log('PASS live preview updates and category navigation works');
  await click('Save Draft');
  await wait("document.body.textContent.includes('Website draft saved.')");
  assert.equal(
    await evaluate(
      `JSON.parse(localStorage.getItem('content-studio-sample-v1')).kb.site.published`,
    ),
    null,
  );
  await click('Publish Website');
  await wait("document.body.textContent.includes('Website published.')");
  await mkdir('test-results', { recursive: true });
  await writeFile(
    'test-results/kb-builder.png',
    Buffer.from(
      (await send('Page.captureScreenshot', { format: 'png' })).data,
      'base64',
    ),
  );
  await send('Page.navigate', {
    url: 'http://127.0.0.1:4183/kb/zapbills-sample',
  });
  await wait(
    "document.querySelector('.kb-hero h1')?.textContent==='Browser-tested help center'",
  );
  await wait("window.location.pathname==='/knowledge-base'");
  assert.equal(
    await evaluate("Boolean(document.querySelector('.kb-layout-help-center'))"),
    true,
  );
  assert.equal(
    await evaluate(
      "getComputedStyle(document.querySelector('.kb-section-categories .kb-cards')).gridTemplateColumns.split(' ').length",
    ),
    3,
  );
  assert.equal(
    await evaluate(
      "getComputedStyle(document.querySelector('.kb-section-pair')).gridTemplateColumns.split(' ').length",
    ),
    2,
  );
  assert.equal(
    await evaluate(
      "getComputedStyle(document.querySelector('.kb-root')).getPropertyValue('--kb-bg').trim()",
    ),
    '#fff',
  );
  await evaluate(
    "document.querySelector('.kb-root').classList.replace('kb-light','kb-dark')",
  );
  assert.equal(
    await evaluate(
      "getComputedStyle(document.querySelector('.kb-root')).getPropertyValue('--kb-bg').trim()",
    ),
    '#111827',
  );
  await evaluate(
    "document.querySelector('.kb-root').classList.replace('kb-dark','kb-light')",
  );
  for (const [width, columns] of [
    [768, 2],
    [390, 1],
  ]) {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width === 390,
    });
    assert.equal(
      await evaluate(
        "getComputedStyle(document.querySelector('.kb-section-categories .kb-cards')).gridTemplateColumns.split(' ').length",
      ),
      columns,
    );
    assert.equal(
      await evaluate(
        "getComputedStyle(document.querySelector('.kb-section-pair')).gridTemplateColumns.split(' ').length",
      ),
      1,
    );
    assert.equal(
      await evaluate('document.documentElement.scrollWidth>window.innerWidth'),
      false,
    );
  }
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1600,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  });
  console.log(
    'PASS responsive category columns, paired sections, light/dark themes and no homepage overflow',
  );
  assert.equal(
    await evaluate(
      "/\\d+ articles?/.test(document.querySelector('.kb-section-categories').textContent)",
    ),
    false,
  );
  await writeFile(
    'test-results/kb-desktop.png',
    Buffer.from(
      (await send('Page.captureScreenshot', { format: 'png' })).data,
      'base64',
    ),
  );
  await evaluate(
    "[...document.querySelectorAll('.kb-section-categories a')].find(a=>a.textContent.includes('Setup guide')).click()",
  );
  await wait("document.querySelector('.kb-step-card')!==null");
  assert.equal(
    await evaluate(
      "document.querySelector('.kb-category-heading h1').textContent",
    ),
    'Setup guide',
  );
  await evaluate("document.querySelector('.kb-step-card').click()");
  await wait("document.querySelector('.kb-article h1')!==null");
  await send('Page.navigate', { url: 'http://127.0.0.1:4183/knowledge-base' });
  await wait("document.querySelector('.kb-hero')!==null");
  console.log(
    'PASS configured category cards and ordered integration step navigation',
  );
  await evaluate(
    `(()=>{const input=document.querySelector('.kb-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'invoice');input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();})()`,
  );
  await wait(
    "document.querySelector('.kb-suggestions a')?.textContent.includes('invoice')",
  );
  await evaluate("document.querySelector('.kb-search').requestSubmit()");
  await wait(
    "document.querySelector('.kb-section h1')?.textContent.includes('Search results')",
  );
  assert.ok(
    await evaluate(
      "document.querySelector('.kb-card mark')?.textContent.toLowerCase()==='invoice'",
    ),
  );
  console.log(
    'PASS public search suggestions, results and highlighted matches',
  );
  await send('Page.navigate', {
    url: 'http://127.0.0.1:4183/kb/zapbills-sample/article/welcome-to-zapbills',
  });
  await wait(
    "document.querySelector('.kb-article h1')?.textContent==='Welcome to your ZapBills workspace'",
  );
  assert.equal(
    await evaluate('document.title'),
    'Welcome to your ZapBills workspace | ZapBills',
  );
  await wait(
    "window.location.pathname==='/knowledge-base/article/welcome-to-zapbills'",
  );
  await click('Helpful');
  await wait("document.body.textContent.includes('Thanks for your feedback.')");
  await evaluate("document.querySelector('.kb-toc a').click()");
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await delay(300);
  assert.equal(
    await evaluate('document.documentElement.scrollWidth>window.innerWidth'),
    false,
    'Mobile reader must not overflow',
  );
  await writeFile(
    'test-results/kb-mobile.png',
    Buffer.from(
      (await send('Page.captureScreenshot', { format: 'png' })).data,
      'base64',
    ),
  );
  console.log(
    'PASS public deep links, metadata, feedback, TOC and mobile layout',
  );
  assert.deepEqual(exceptions, [], 'No uncaught browser exceptions');
  await send('Browser.close');
} finally {
  socket?.close();
  browser.kill();
  await new Promise((resolve) => server.httpServer.close(resolve));
  // Delete only the unique temporary profile created by this process.
  if (
    path.dirname(path.resolve(profile)) === path.resolve(tmpdir()) &&
    path.basename(profile).startsWith('cms-kb-browser-')
  ) {
    await delay(500);
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 300,
    }).catch(() => {});
  }
}
