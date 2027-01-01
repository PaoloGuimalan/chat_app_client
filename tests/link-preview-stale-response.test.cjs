/* useLinkPreview: removing the URL or disabling it must cancel an in-flight preview request. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://local.test/' });
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { renderHook, act, cleanup } = require('@testing-library/react');

const source = fs.readFileSync(
  path.join(__dirname, '../src/reusables/hooks/useLinkPreview.ts'),
  'utf8',
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

function loadUseLinkPreview(GetLinkPreviewRequest) {
  const module_ = { exports: {} };
  vm.runInNewContext(compiled, {
    module: module_,
    exports: module_.exports,
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    require(id) {
      if (id === 'react') return React;
      if (id === './requests') return { GetLinkPreviewRequest };
      if (id === './reusable') {
        return { extractFirstUrl: text => (text.match(/https?:\/\/\S+/) || [null])[0] };
      }
      throw new Error(`Unmocked import: ${id}`);
    },
  });
  return module_.exports.useLinkPreview;
}

/* A request that stays pending until the test settles it, rejecting on abort like a real fetch wrapper. */
function deferredRequests() {
  const requests = [];
  const GetLinkPreviewRequest = (body, signal) =>
    new Promise((resolve, reject) => {
      const entry = { body, resolve, reject };
      requests.push(entry);
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
  return { requests, GetLinkPreviewRequest };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const preview = {
  url: 'https://example.com/article',
  resolved_url: 'https://example.com/article',
  title: 'An article',
  description: null,
  image: null,
  site_name: null,
  favicon: null,
  embed_type: null,
  embed_url: null,
  embed_provider: null,
  embed_width: null,
  embed_height: null,
  embed_layout: null,
  status: 'ok',
};

test('removing the URL cancels the in-flight preview request and ignores its late response', async () => {
  const { requests, GetLinkPreviewRequest } = deferredRequests();
  const useLinkPreview = loadUseLinkPreview(GetLinkPreviewRequest);

  const { result, rerender, unmount } = renderHook(
    ({ text }) => useLinkPreview({ text, debounceMs: 20 }),
    { initialProps: { text: 'look at https://example.com/article' } },
  );

  await act(async () => {
    await wait(40);
  });
  assert.equal(requests.length, 1);
  assert.equal(result.current.status, 'loading');

  rerender({ text: 'no link here' });
  await act(async () => {
    await wait(40);
  });
  assert.deepEqual(
    { status: result.current.status, url: result.current.url, preview: result.current.preview },
    { status: 'idle', url: null, preview: null },
  );

  await act(async () => {
    requests[0].resolve(preview);
    await wait(10);
  });
  assert.deepEqual(
    { status: result.current.status, url: result.current.url, preview: result.current.preview },
    { status: 'idle', url: null, preview: null },
  );

  unmount();
  cleanup();
});

test('disabling the preview cancels the in-flight request so its late response cannot publish a preview', async () => {
  const { requests, GetLinkPreviewRequest } = deferredRequests();
  const useLinkPreview = loadUseLinkPreview(GetLinkPreviewRequest);

  const { result, rerender, unmount } = renderHook(
    ({ text, enabled }) => useLinkPreview({ text, enabled, debounceMs: 20 }),
    { initialProps: { text: 'see https://example.com/article', enabled: true } },
  );

  await act(async () => {
    await wait(40);
  });
  assert.equal(requests.length, 1);
  assert.equal(result.current.status, 'loading');

  rerender({ text: 'see https://example.com/article', enabled: false });
  assert.deepEqual(
    { status: result.current.status, url: result.current.url, preview: result.current.preview },
    { status: 'idle', url: null, preview: null },
  );

  await act(async () => {
    requests[0].resolve(preview);
    await wait(10);
  });
  assert.deepEqual(
    { status: result.current.status, url: result.current.url, preview: result.current.preview },
    { status: 'idle', url: null, preview: null },
  );

  unmount();
  cleanup();
});

test('a resolved preview still displays and can be dismissed', async () => {
  const { requests, GetLinkPreviewRequest } = deferredRequests();
  const useLinkPreview = loadUseLinkPreview(GetLinkPreviewRequest);

  const { result, unmount } = renderHook(
    ({ text }) => useLinkPreview({ text, debounceMs: 20 }),
    { initialProps: { text: 'see https://example.com/article' } },
  );

  await act(async () => {
    await wait(40);
  });
  await act(async () => {
    requests[0].resolve(preview);
    await wait(10);
  });
  assert.equal(result.current.status, 'ok');
  assert.deepEqual(result.current.preview, preview);

  act(() => {
    result.current.dismiss();
  });
  assert.equal(result.current.status, 'idle');
  assert.equal(result.current.preview, null);

  unmount();
  cleanup();
});
