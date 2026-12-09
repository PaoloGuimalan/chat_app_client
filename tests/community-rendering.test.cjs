const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<html></html>', { url: 'https://fixture.test', pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
global.localStorage = dom.window.localStorage;
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
localStorage.setItem('authtoken', 'fixture-token');
const root = path.join(__dirname, '../src');
const resetHooks = [];
let showMenus = false, commentRows = [], mediaModal = false;
let editFooter, editUploads = [];
let previewPath = '/fixture', previewState, onNavigate, inView = false, viewEvents = [];
let commentSaves = [];
let mentionPeople = [];
let reviewLoads = [];
const postPreviews = new Map();
const auth = { auth: true, user: { entity_id: 'viewer', userID: 'viewer-user', username: 'viewer', fullName: { firstName: 'Viewer', lastName: 'Person' }, profile: 'none' } };
const plain = ({ children }) => React.createElement('div', null, children);
const avatar = props => React.createElement('span', { 'data-avatar-id': props.entityId || props.id }, props.name);
const originalLoad = Module._load;
Module._extensions['.ts'] = Module._extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
Module._extensions['.css'] = () => { };
Module._load = function (request, parent, isMain) {
  if (request === 'react-dom' && parent?.filename.endsWith('PostOptions.tsx'))
    return { createPortal: child => child };
  if (request === '@/reusables/hooks/useScopedPortalRoot')
    return { useScopedPortalRoot: () => document.body };
  if (request === 'react' && parent?.filename.endsWith('EditPost.tsx')) {
    return { ...React, useState: value => React.useState(typeof value === 'function'
      ? [{ key: 'new', src: 'blob:fixture', mime: 'image/jpeg', name: 'photo.jpg', file: new dom.window.File(['photo'], 'photo.jpg', { type: 'image/jpeg' }) }]
      : value) };
  }
  if (request === 'react' && parent?.filename.endsWith('PostOptions.tsx')) {
    let count = 0;
    resetHooks.push(() => count = 0);
    return { ...React, useState: value => React.useState(count++ === 0 && showMenus ? true : value) };
  }
  if (request === 'react' && parent?.filename.endsWith('PostItem.tsx')) {
    let count = 0;
    resetHooks.push(() => count = 0);
    return { ...React, useState: value => React.useState(value === null ? false : count++ === 0 && mediaModal ? true : value) };
  }
  if (request === 'react' && parent?.filename.endsWith('PostComment.tsx')) {
    let count = 0;
    resetHooks.push(() => count = 0);
    return { ...React, useState: value => { const n = count++; return React.useState(n === 0 ? { count: commentRows.length, results: commentRows, next: null, previous: null } : n === 1 ? true : value); } };
  }
  if (request === 'react-redux')
    return { useSelector: fn => fn({ authentication: auth, emojilist: [], screensizelistener: { W: 1200, H: 900 } }) };
  if (request === 'react-router-dom')
    return { useNavigate: () => (...args) => onNavigate?.(...args), useLocation: () => ({ pathname: previewPath, search: '', hash: '', state: previewState }), useSearchParams: () => [new URLSearchParams(), () => {}],
      Link: ({ to, state, ...props }) => React.createElement('a', { href: to, ...props }) };
  if (request === 'framer-motion')
    return { useInView: () => inView, motion: new Proxy({}, { get: (_, tag) => ({ children, ...props }) => React.createElement(tag, { className: props.className }, children) }) };
  if (request === '@/reusables/design')
    return { Card: plain, Icon: () => null, Avatar: avatar, PageFlag: () => null, BotFlag: () => null,
      Btn: ({ children, onClick, disabled }) => React.createElement('button', { onClick, disabled }, children),
      SegTabs: ({ tabs, onChange }) => React.createElement('nav', null, tabs.map(tab => React.createElement('button', { key: tab.key, onClick: () => onChange(tab.key) }, tab.label))) };
  if (request === '@/reusables/hooks/requests')
    return {
      UpdatePostRequest: async (id) => ({ status: true, post: { post_id: id } }),
      CommentTypingBroadcastRequest() {},
      GetCommentsRequest: async () => ({ count: 0, results: [], next: null, previous: null }),
      GetPostPreviewRequest: async ({ postID }) => postPreviews.get(postID) ?? null,
      NetworkOverviewRequest: async () => ({ connections: { results: mentionPeople }, following: { results: [] } }),
      SaveCommentRequest: (...args) => new Promise((resolve, reject) => commentSaves.push({ args, resolve, reject })),
    };
  if (request === '@/reusables/hooks/communityRequests') return {
    getCommunity: async () => ({ result: { capabilities: {} } }),
    listAuthorSubmissions: (...args) => new Promise(resolve => reviewLoads.push({ method: 'submissions', args, resolve })),
    listCommunityApprovals: (...args) => new Promise(resolve => reviewLoads.push({ method: 'approvals', args, resolve })),
  };
  if (request === '@/reusables/hooks/mediaUpload')
    return { uploadFiles: async (options) => { editUploads.push(options); return [{ fileUrl: '/anonymous/photo.jpg' }]; } };
  if (request === './PostEditLayout')
    return { __esModule: true, default: ({ footer, children }) => { editFooter = footer; return children; } };
  if (request === '@/reusables/hooks/hashtags')
    return { highlightHashtags: x => x, useHashtagNavigation: () => ({}) };
  if (request === '@/reusables/hooks/reusable')
    return { timeSince: () => 'just now', getActiveAvatar: () => ({}) };
  if (request === '@/reusables/hooks/postUpdates')
    return { usePostUpdate: () => { }, publishPostUpdate() { } };
  if (request === '@/reusables/hooks/localforagehelper')
    return { persistViewPosts: (id, data) => viewEvents.push({ id, data }) };
  if (request === '@/reusables/hooks/postRealtime')
    return { usePostActivityStream: () => { } };
  if (request === '@/reusables/hooks/useLinkPreview')
    return { useLinkPreview: () => ({ dismiss() { } }) };
  if (request === '@/reusables/hooks/errormessages')
    return {};
  if (request === '@/reusables/hooks/env_configs')
    return { __esModule: true, default: { USER_SERVICE_API: 'https://fixture.invalid' } };
  if (request === '@/redux/actions/states')
    return { commentsliststate: { results: [] } };
  if (request === '@/app/reusables/HashtagField')
    return { __esModule: true, default: plain };
  if (request === 'dompurify')
    return { __esModule: true, default: { sanitize: x => x } };
  if (request === 'react-responsive-carousel')
    return { Carousel: plain };
  if (request === '@/app/reusables/Modal')
    return { __esModule: true, default: props => props.component || props.content || props.children || null };
  if (/(?:NewPostModal|SendPostModal|CreateMomentModal|EditPost|ChangePostAudience|EditTagsModal|ReportModal|MessageContent|HashtagField|PostEmojis|LinkPreviewCard|CachedImage|OverlayLoader|OverlayMessage|PostCommentLoader|SharePostButton)$/.test(request))
    return { __esModule: true, default: () => null, NewPostModal: () => null };
  if (request.startsWith('@/'))
    request = path.join(root, request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};
const PostItem = require('../src/app/tabs/profile/user/PostItem.tsx').default;
const { CommunityPostScope } = require('../src/app/reusables/CommunityPostScope.ts');
const SavedPostItem = require('../src/app/tabs/profile/user/SavedPostItem.tsx').default;
const PostPreviewModal = require('../src/app/tabs/profile/user/PostPreviewModal.tsx').default;
const PostOptions = require('../src/app/tabs/profile/user/PostOptions.tsx').default;
const PostComment = require('../src/app/widgets/items/PostComment.tsx').default;
const ContentCard = require('../src/app/tabs/search/partials/ContentCard.tsx').default;
const RemovedPostPreview = require('../src/app/tabs/moderation/RemovedPostPreview.tsx').default;
const { SharedPostCard } = require('../src/app/tabs/moments/CreateMomentModal.tsx');
const EditPost = require('../src/app/widgets/modals/EditPost/EditPost.tsx').default;
const PostDestination = require('../src/app/reusables/PostDestination.tsx').default;
const ProfileComposerContent = require('../src/app/reusables/ProfileComposerContent.tsx').default;
const ReplyTargetPreview = require('../src/app/tabs/messenger/partials/ReplyTargetPreview.tsx').default;
const SceneCard = require('../src/app/tabs/scenes/SceneCard.tsx').default;
const { replyTargetSummary } = require('../src/reusables/hooks/replyTargets.ts');
const { lastMessagePreview } = require('../src/app/tabs/messenger/conversationPreview.ts');
const community = { realm_id: 'realm-community', entity_id: 'community', name: 'Garden Club', slug: 'garden-club', profile: 'none', is_private: false, is_member: true };
const person = { id: 'author', type: 'user', details: { id: 'author-user', username: 'author', first_name: 'Alice', middle_name: 'N/A', last_name: 'Member', profile: 'none' } };
const post = overrides => ({ post_id: 'post', caption: 'A contribution', entity: person, tagging: [], references: [], preview: [], score: { comments_count: 0, shares_count: 0 }, is_archived: false, is_shared: false, privacy_status: 'public', date_posted: '2026-10-25T00:00:00Z', content_type: 'text', on_feed: 'feed', ...overrides });
const scenePost = overrides => post({
  content_type: 'scene',
  is_saved: true,
  saves_count: 2,
  score: { comments_count: 3, shares_count: 4 },
  references: [{ reference: '/video.mp4', reference_media_type: 'video/mp4' }],
  details: { duration_ms: 24000, has_audio: true, poster: { url: '/poster.jpg' } },
  ...overrides,
});
const anonymous = post({ entity: null, is_anonymous: true, is_owner: true, community, entity_reaction: 'emoji', entity_reaction_is_anonymous: true });
const render = (component, props) => { resetHooks.forEach(reset => reset()); return renderToStaticMarkup(React.createElement(component, props)); };

test('embedded readonly review content shares the review surface while ordinary cards keep their border', () => {
  for (const embedded of [true, false]) {
    const html = render(PostItem, { mp: post({ community, read_only: true }), isSharePreview: true, embedded });
    const document = new JSDOM(html).window.document;
    const card = document.querySelector('.cl-post-item-card');
    assert.ok(card.getAttribute('style').includes(embedded ? 'border:none' : 'border:1px solid var(--border)'));
    assert.equal(card.style.borderRadius, embedded ? '0px' : 'var(--r-lg)');
    assert.equal(card.textContent.includes('Alice Member'), true);
    assert.equal(card.textContent.includes('A contribution'), true);
    assert.equal(document.querySelector('[aria-label="React"]'), null);
  }
});

test('the Scene feed reason sits directly above the video inside its card', () => {
  const scene = scenePost({ feed_reason: { type: 'comment', entity: person } });
  const feed = new JSDOM(render(PostItem, { mp: scene, isSharePreview: false, inFeed: true })).window.document;
  const reason = feed.querySelector('.cl-post-item-shell > .cl-feed-reason.cl-scene-feed-reason');
  assert.match(reason?.textContent ?? '', /Alice Member commented on this post/);
  assert.ok(reason.nextElementSibling.matches('.cl-scene-card'));

  for (const props of [{ isSharePreview: true }, { isSharePreview: false, sceneViewer: { back() {} } }]) {
    const document = new JSDOM(render(PostItem, { mp: scene, ...props })).window.document;
    assert.equal(document.querySelector('.cl-feed-reason'), null);
  }
  const unknown = scenePost({ feed_reason: { type: 'unknown', entity: person } });
  const document = new JSDOM(render(PostItem, { mp: unknown, isSharePreview: false, inFeed: true })).window.document;
  assert.equal(document.querySelector('.cl-scene-feed-reason'), null);
});

test('embedded Scenes use the video card and detail comments open only for the Comment shortcut', () => {
  const scene = scenePost();
  const shared = new JSDOM(render(PostItem, { mp: scene, isSharePreview: true })).window.document;
  assert.match(shared.querySelector('.cl-scene-card > .cl-scene-card__header--inline').textContent, /Alice Member/);
  assert.equal(shared.querySelector('.cl-scene-card__caption > header'), null);
  assert.ok(shared.querySelector('.cl-scene-card__options button'));
  assert.equal(shared.querySelector('button[aria-label="Back to previous view"]'), null);
  assert.equal(shared.querySelector('video').getAttribute('poster'), '/poster.jpg');
  assert.equal(shared.querySelector('video').getAttribute('src'), '/video.mp4');
  assert.equal(shared.querySelector('a[aria-label="Open Scene"]').getAttribute('href'), '/scenes/post');
  assert.equal(shared.querySelector('button[aria-label="Unsave Scene, 2 saves"]').getAttribute('aria-pressed'), 'true');
  assert.equal(shared.querySelector('button[aria-label="Comments, 3 comments"]').textContent, '3');
  assert.ok(shared.querySelector('.cl-scene-identity-static'));

  const viewer = new JSDOM(render(PostItem, { mp: scene, isSharePreview: false, sceneViewer: { back() {} } })).window.document;
  assert.ok(viewer.querySelector('.cl-scene-layout > .cl-scene-card video'));
  assert.match(viewer.querySelector('.cl-scene-card__caption > header').textContent, /Alice Member/);
  assert.equal(viewer.querySelector('.cl-scene-card__header--inline'), null);
  assert.ok(viewer.querySelector('.cl-scene-card__back[aria-label="Back to previous view"]'));
  assert.ok(viewer.querySelector('button[aria-label="Play Scene"]'));
  assert.equal(viewer.querySelector('button[aria-label="Comments, 3 comments"]').getAttribute('aria-expanded'), 'false');
  assert.equal(viewer.querySelector('textarea[placeholder="Write a comment..."]'), null);

  const enteredViaComment = new JSDOM(render(PostItem, {
    mp: scene, isSharePreview: false, sceneViewer: { back() {}, focusComments: true },
  })).window.document;
  const toggle = enteredViaComment.querySelector('button[aria-label="Comments, 3 comments"]');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  const comments = enteredViaComment.getElementById(toggle.getAttribute('aria-controls'));
  assert.ok(enteredViaComment.querySelector('.cl-scene-card__back'));
  assert.equal(comments.querySelector('button[aria-label="Back to previous view"]'), null);
  assert.ok(comments.querySelector('textarea[placeholder="Write a comment..."]'));
});

test('only the Scene viewer expands a caption and resets its scroll position when collapsed', () => {
  const { render: mount, cleanup, fireEvent } = require('@testing-library/react');
  const proto = window.Element.prototype;
  const scrollHeight = Object.getOwnPropertyDescriptor(proto, 'scrollHeight');
  const clientHeight = Object.getOwnPropertyDescriptor(proto, 'clientHeight');
  Object.defineProperties(proto, {
    scrollHeight: { configurable: true, get: () => 90 },
    clientHeight: { configurable: true, get: () => 60 },
  });
  const scene = scenePost({ caption: 'A long caption with lots of details. '.repeat(12) });
  try {
    resetHooks.forEach(reset => reset());
    const inline = mount(React.createElement(PostItem, { mp: scene, isSharePreview: true }));
    assert.equal(inline.queryByRole('button', { name: /more/i }), null);
    assert.equal(inline.container.querySelector('.cl-scene-caption-copy').getAttribute('data-expanded'), 'false');
    inline.unmount();

    resetHooks.forEach(reset => reset());
    const viewer = mount(React.createElement(PostItem, { mp: scene, isSharePreview: false, sceneViewer: { back() {} } }));
    const caption = viewer.container.querySelector('.cl-scene-caption-copy');
    const toggle = viewer.getByRole('button', { name: 'See more' });
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    fireEvent.click(toggle);
    assert.equal(toggle.textContent, 'See less');
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(caption.tabIndex, 0);
    caption.scrollTop = 60;
    fireEvent.click(toggle);
    assert.equal(caption.getAttribute('data-expanded'), 'false');
    assert.equal(caption.getAttribute('tabindex'), null);
    assert.equal(caption.scrollTop, 0);
  } finally {
    cleanup();
    Object.defineProperties(proto, { scrollHeight, clientHeight });
  }
});

test('a shared Scene or lone regular video watches the entire feed card and prefers sound', async () => {
  const { render: mount, cleanup, act, fireEvent, waitFor } = require('@testing-library/react');
  const oldObserver = window.IntersectionObserver;
  const oldResizeObserver = global.ResizeObserver;
  const media = window.HTMLMediaElement.prototype;
  const { play, pause } = media;
  const observers = [];
  const attempts = [];
  global.IntersectionObserver = window.IntersectionObserver = class {
    constructor(callback, options) { this.show = callback; this.threshold = options.threshold; }
    observe(target) { this.target = target; observers.push(this); }
    disconnect() {}
  };
  global.ResizeObserver = class { observe() {} disconnect() {} };
  media.play = async function () {
    attempts.push(this.muted);
    fireEvent.play(this);
  };
  media.pause = function () { fireEvent.pause(this); };
  const movie = { reference_id: 'video', reference: '/video.mp4', reference_media_type: 'video/mp4' };
  const photo = { reference_id: 'photo', reference: '/photo.jpg', reference_media_type: 'image/jpeg' };
  const share = post({ post_id: 'reshare', is_shared: true, references: [{ reference: 'original' }] });
  try {
    for (const [source, eligible] of [[scenePost(), true], [post({ references: [movie] }), true], [post({ references: [movie, photo] }), false]]) {
      observers.length = attempts.length = 0;
      postPreviews.set('original', source);
      resetHooks.forEach(reset => reset());
      const view = mount(React.createElement(PostItem, { mp: share, isSharePreview: false, inFeed: true }));
      await act(async () => {});
      assert.ok(view.container.querySelector('video'));
      const wholeCard = observers.find(observer => observer.threshold === 1);
      if (eligible) {
        assert.ok(wholeCard, 'the original media registers for whole-card autoplay');
        assert.equal(wholeCard.target, view.container.firstElementChild);
        assert.equal(view.container.querySelectorAll('.cl-post-item-card').length, source.content_type === 'scene' ? 1 : 2);
        await act(async () => wholeCard.show([{ isIntersecting: true, intersectionRatio: 0.99 }]));
        assert.deepEqual(attempts, []);
        await act(async () => wholeCard.show([{ isIntersecting: true, intersectionRatio: 1 }]));
        await waitFor(() => assert.deepEqual(attempts, [false]));
      } else {
        assert.equal(wholeCard, undefined);
        assert.deepEqual(attempts, []);
      }
      view.unmount();
    }
  } finally {
    cleanup();
    postPreviews.delete('original');
    window.IntersectionObserver = oldObserver;
    delete global.IntersectionObserver;
    global.ResizeObserver = oldResizeObserver;
    media.play = play;
    media.pause = pause;
  }
});

test('opening a feed Scene carries its current time into viewer playback', () => {
  const { render: mount, cleanup, fireEvent } = require('@testing-library/react');
  const prototype = window.HTMLMediaElement.prototype;
  const play = prototype.play;
  const attempts = [];
  prototype.play = async function () {
    attempts.push({ muted: this.muted, time: this.currentTime });
    fireEvent.play(this);
  };
  try {
    const card = mount(React.createElement(SceneCard, { post: scenePost() }));
    card.container.querySelector('video').currentTime = 12.75;
    let navigation;
    onNavigate = (path, options) => { navigation = { path, options }; };
    fireEvent.click(card.getByRole('link', { name: 'Open Scene' }));
    assert.equal(navigation?.path, '/scenes/post');
    assert.equal(navigation.options.state.sceneStartTime, 12.75);
    card.unmount();
    previewState = navigation.options.state;
    const view = mount(React.createElement(SceneCard, { post: scenePost(), viewer: true }));
    assert.deepEqual(attempts, [{ muted: false, time: 12.75 }]);
    assert.equal(view.getByRole('button', { name: 'Pause Scene' }).disabled, false);
  } finally {
    cleanup();
    previewState = undefined;
    onNavigate = undefined;
    prototype.play = play;
  }
});

test('Scene detail toggles comments independently of video playback and restores focus on close', async () => {
  const { render: mount, act, cleanup, fireEvent } = require('@testing-library/react');
  resetHooks.forEach(reset => reset());
  const view = mount(React.createElement(PostItem, {
    mp: scenePost(), isSharePreview: false, sceneViewer: { back() {} },
  }));
  try {
    const video = view.container.querySelector('video');
    let paused = true;
    Object.defineProperties(video, {
      paused: { get: () => paused },
      play: { value: async () => { paused = false; fireEvent.play(video); } },
      pause: { value: () => { paused = true; fireEvent.pause(video); } },
    });
    fireEvent.click(view.getByRole('button', { name: 'Play Scene' }));
    assert.equal(paused, false);
    const commentButton = view.getByRole('button', { name: 'Comments, 3 comments' });
    await act(async () => fireEvent.click(commentButton));
    assert.equal(commentButton.getAttribute('aria-expanded'), 'true');
    assert.equal(paused, false);
    const composer = view.getByPlaceholderText('Write a comment...');
    composer.focus();
    fireEvent.keyDown(composer, { key: 'Escape' });
    assert.equal(commentButton.getAttribute('aria-expanded'), 'false');
    assert.equal(document.activeElement, commentButton);
    assert.ok(view.container.querySelector('aside[inert]'));
    fireEvent.click(view.getByRole('button', { name: 'Pause Scene' }));
    assert.equal(paused, true);
  } finally {
    cleanup();
  }
});

test('a visible feed Scene prefers sound, preserves a manual pause, and stops out of view', async () => {
  const { render: mount, cleanup, act, fireEvent } = require('@testing-library/react');
  let observe;
  const previousObserver = window.IntersectionObserver;
  window.IntersectionObserver = class {
    constructor(callback) { observe = callback; }
    observe() {}
    disconnect() {}
  };
  const view = mount(React.createElement(SceneCard, { post: scenePost(), canInteract: false, autoPlay: true }));
  try {
    const video = view.container.querySelector('video');
    let paused = true;
    const attempts = [];
    Object.defineProperties(video, {
      paused: { get: () => paused },
      play: { value: async () => {
        attempts.push(video.muted);
        if (attempts.length === 1) throw new window.DOMException('Autoplay blocked', 'NotAllowedError');
        paused = false;
        fireEvent.play(video);
      } },
      pause: { value: () => { paused = true; fireEvent.pause(video); } },
    });
    const visibility = ratio => act(async () => observe([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]));
    await visibility(0.3);
    assert.deepEqual(attempts, []);
    await visibility(0.6);
    assert.deepEqual(attempts, [false, true]);
    fireEvent.click(view.getByRole('button', { name: 'Pause Scene' }));
    await visibility(0.9);
    assert.equal(paused, true);
    assert.equal(attempts.length, 2);
    await visibility(0.3);
    await visibility(0.7);
    assert.equal(paused, false);
    await visibility(0);
    assert.equal(paused, true);
  } finally {
    cleanup();
    window.IntersectionObserver = previousObserver;
  }
});

test('three fully visible feed cards pick the topmost, then keep the current winner', () => {
  const { observeFeedAutoplay, takeManualFeedPlayback } = require('../src/app/reusables/videoPlayback.ts');
  const previous = window.IntersectionObserver;
  const previousTimeout = window.setTimeout;
  const observers = [];
  const timers = [];
  window.setTimeout = callback => timers.push(callback);
  window.IntersectionObserver = class {
    constructor(callback, options) { this.show = callback; this.threshold = options.threshold; }
    observe(target) { this.target = target; observers.push(this); }
    disconnect() {}
  };
  const player = () => ({
    paused: true,
    ended: false,
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
  });
  const players = [player(), player(), player()];
  const cards = players.map((_, index) => {
    const card = document.createElement('article');
    card.getBoundingClientRect = () => ({ top: index * 200, left: 0 });
    return card;
  });
  const clean = cards.map((card, index) => observeFeedAutoplay(card, players[index], () => true));
  const show = (index, ratio) => observers[index].show([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
  const flush = () => timers.splice(0).forEach(callback => callback());
  const playing = () => players.map(video => !video.paused);
  try {
    assert.equal(observers[0].target, cards[0]);
    assert.equal(observers[0].threshold, 1);
    show(0, 0.99);
    flush();
    assert.deepEqual(playing(), [false, false, false]);
    show(2, 1);
    show(1, 1);
    show(0, 1);
    flush();
    assert.deepEqual(playing(), [true, false, false]);
    show(0, 0.8);
    flush();
    assert.deepEqual(playing(), [false, true, false]);
    show(0, 1);
    flush();
    assert.deepEqual(playing(), [false, true, false]);
    takeManualFeedPlayback(players[2]);
    players[2].play();
    assert.deepEqual(playing(), [false, true, true]);
    show(2, 0.6);
    show(1, 0.8);
    flush();
    assert.deepEqual(playing(), [true, false, true]);
  } finally {
    clean.forEach(dispose => dispose());
    flush();
    window.IntersectionObserver = previous;
    window.setTimeout = previousTimeout;
  }
});

test('the Scene seek band captures the pointer and clamps drags beyond both ends', () => {
  const { render: mount, cleanup, fireEvent } = require('@testing-library/react');
  const view = mount(React.createElement(SceneCard, { post: scenePost(), canInteract: false, viewer: true }));
  try {
    const video = view.container.querySelector('video');
    const seek = view.getByRole('slider', { name: 'Seek Scene' });
    const track = view.container.querySelector('.cl-scene-seek__track');
    assert.ok(track.closest('.cl-scene-card__media'));
    track.getBoundingClientRect = () => ({ left: 20, width: 200 });
    let captured;
    seek.setPointerCapture = (pointerId) => { captured = pointerId; };
    const pointer = (target, type, clientX, clientY) => {
      const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
      Object.defineProperty(event, 'pointerId', { value: 7 });
      fireEvent(target, event);
    };
    pointer(seek, 'pointerdown', 120, 10);
    assert.equal(captured, 7);
    assert.equal(video.currentTime, 12);
    pointer(document.body, 'pointermove', 500, 300);
    assert.equal(video.currentTime, 24);
    pointer(document.body, 'pointerup', -100, -200);
    assert.equal(video.currentTime, 0);
    assert.equal(seek.parentElement.dataset.seeking, 'false');
  } finally {
    cleanup();
  }
});

test('chat and Moments render a sent Scene as a playable card while regular shared posts retain their preview', async () => {
  const { render: mount, cleanup, waitFor, fireEvent } = require('@testing-library/react');
  const scene = scenePost({ post_id: 'shared-scene' });
  const card = { type: 'post', id: scene.post_id, status: 'active', content: { postType: 'scene', caption: scene.caption } };
  postPreviews.set(scene.post_id, scene);
  resetHooks.forEach(reset => reset());
  const chat = mount(React.createElement(ReplyTargetPreview, { card, asMessage: true, yourReply: true }));
  try {
    await waitFor(() => assert.ok(chat.getByRole('button', { name: 'Play Scene' })));
    const video = chat.container.querySelector('video');
    let mutedAtPlay;
    video.play = async () => { mutedAtPlay = video.muted; };
    fireEvent.click(chat.getByRole('button', { name: 'Play Scene' }));
    assert.equal(mutedAtPlay, false);
    assert.equal(chat.getByRole('link', { name: 'Open Scene' }).getAttribute('href'), '/scenes/shared-scene');
    video.currentTime = 5.4;
    let navigation;
    onNavigate = (path, options) => { navigation = { path, options }; };
    fireEvent.click(chat.getByRole('link', { name: 'Open Scene' }));
    assert.equal(navigation?.path, '/scenes/shared-scene');
    assert.equal(navigation.options.state.sceneStartTime, 5.4);
    assert.equal(chat.queryByRole('group', { name: 'Post actions' }), null);
    assert.equal(chat.queryByRole('button', { name: 'Post options' }), null);
    assert.equal(chat.container.querySelector('.cl-scene-card__rail'), null);
    assert.ok(chat.container.querySelector('.cl-scene-card__header--inline .cl-scene-header-avatar'));
    assert.equal(chat.container.querySelector('.cl-scene-card__caption > header'), null);
    assert.equal(replyTargetSummary(card), 'Sent a Scene · A contribution');
    assert.equal(lastMessagePreview({ messageType: 'post', content: 'Sent a post', postType: 'scene' }, 'viewer').text, 'Sent a Scene');

    const regularCard = { ...card, content: { caption: 'Ordinary post' } };
    assert.match(render(ReplyTargetPreview, { card: regularCard, asMessage: true, yourReply: true }), /Ordinary post/);
    assert.equal(replyTargetSummary(regularCard), 'Sent a post · Ordinary post');
    assert.match(render(SharedPostCard, { post: scene }), /aria-label="Play Scene"/);
    assert.doesNotMatch(render(SharedPostCard, { post: post() }), /cl-scene-card/);
  } finally {
    cleanup();
    onNavigate = undefined;
    postPreviews.clear();
  }
});

test('the community composer offers Scenes while other Studio composers also offer Moments', () => {
  const props = { value: '', placeholder: 'Create a post', showMoments: true, showScenes: true, onOpen() {}, onChange() {} };
  const labels = (communityId) => [...new JSDOM(render(ProfileComposerContent, {
    ...props, communityId,
  })).window.document.querySelectorAll('button')].map(button => button.textContent);
  assert.deepEqual(labels('community'), ['Photos/Videos', 'Scenes', 'Post']);
  assert.deepEqual(labels(), ['Photos/Videos', 'Moments', 'Scenes', 'Post']);
});
test('pending user, page and anonymous review cards render before engagement scores exist', () => {
  const pageAuthor = { id: 'page-author', type: 'realm', details: { name: 'Garden Page', slug: 'garden-page' } };
  for (const entity of [person, pageAuthor, null]) {
    for (const is_shared of [false, true]) {
      const html = render(PostItem, { mp: post({
        entity, score: null, community, approval: 0, read_only: true,
        is_anonymous: entity === null, is_shared,
        references: is_shared ? [{ reference: 'source-post' }] : [],
      }), isSharePreview: true, embedded: true });
      assert.match(html, /A contribution/);
      assert.doesNotMatch(html, /aria-label="Post options"|aria-label="React"|Share post/);
      assert.doesNotMatch(html, /NaN|undefined comments|null comments/);
    }
  }
});

for (const profileType of ['user', 'page']) {
  test(`${profileType} profile Submissions mounts real cards with null scores and keeps pending/rejected controls`, async () => {
    const { render: mount, act, cleanup } = require('@testing-library/react');
    const Submissions = require('../src/app/tabs/profile/user/SubmissionsContainer.tsx').default;
    const previousContext = auth.active_entity_context;
    const owner = profileType === 'page' ? 'page-author' : auth.user.entity_id;
    if (profileType === 'page') auth.active_entity_context = { id: owner, type: 'realm' };
    reviewLoads = [];
    resetHooks.forEach(reset => reset());
    const view = mount(React.createElement(Submissions, { ownerEntityId: owner }));
    try {
      assert.ok(view.getByRole('status', { name: 'Loading submissions' }));
      const entity = profileType === 'page'
        ? { id: owner, type: 'realm', details: { name: 'Garden Page', slug: 'garden-page' } }
        : { ...person, id: owner };
      await act(async () => reviewLoads[0].resolve({ results: [
        { post: post({ entity, score: null, community, approval: 0, post_id: 'pending', caption: 'Pending profile submission' }), approval: 0, content_version: 'v1', decision: null },
        { post: post({ entity, score: null, community, approval: 2, post_id: 'rejected', caption: 'Rejected profile submission' }), approval: 2, content_version: 'v2', decision: { id: 'decision', reason: 'Please stay on topic.' } },
      ], count: 2, next: null }));
      assert.ok(view.getByText('Pending profile submission'));
      assert.ok(view.getByText('Rejected profile submission'));
      assert.ok(view.getByText('Pending approval'));
      assert.ok(view.getByText('Unapproved'));
      assert.ok(view.getByText('Please stay on topic.'));
      assert.equal(view.getAllByRole('button', { name: 'Withdraw' }).length, 2);
      assert.ok(view.getByRole('button', { name: 'View decision' }));
      assert.equal(view.queryByRole('button', { name: 'React' }), null);
    } finally {
      view.unmount();
      cleanup();
      if (previousContext === undefined) delete auth.active_entity_context;
      else auth.active_entity_context = previousContext;
    }
  });
}

test('Manage Realm Approvals mounts real pending and rejected cards without engagement scores', async () => {
  const { render: mount, act, cleanup, fireEvent } = require('@testing-library/react');
  const Approvals = require('../src/app/tabs/realms/tabs/Approvals.tsx').default;
  reviewLoads = [];
  resetHooks.forEach(reset => reset());
  const view = mount(React.createElement(Approvals, { realm: {
    id: 'club', type: 'community', capabilities: { can_review_posts: true, can_publish_posts: true },
  } }));
  const result = (approval) => ({ results: [{ post: post({ score: null, community, approval,
      caption: 'Community submission under review' }), approval, content_version: 'v1', decision: null }],
    count: 1, next: null, counts: { posts: 1 } });
  try {
    await act(async () => reviewLoads[0].resolve(result(0)));
    assert.ok(view.getByText('Community submission under review'));
    assert.ok(view.getByRole('button', { name: 'Approve post' }));
    assert.ok(view.getByRole('button', { name: 'Reject post' }));
    fireEvent.click(view.getByRole('button', { name: 'Not approved' }));
    await act(async () => reviewLoads[1].resolve(result(2)));
    assert.ok(view.getByText('Community submission under review'));
    assert.ok(view.getByRole('button', { name: 'Approve post' }));
    assert.equal(view.queryByRole('button', { name: 'Reject post' }), null);
    assert.equal(view.queryByRole('button', { name: 'React' }), null);
  } finally {
    view.unmount();
    cleanup();
  }
});

test('private review cards reuse the post body without public actions or options', () => {
  const html = render(PostItem, { mp: post({ community, approval: 0, read_only: true }), isSharePreview: false });
  assert.match(html, /A contribution/);
  assert.doesNotMatch(html, /aria-label="Post options"|aria-label="React"|Share post/);
});
test('a live post preview stops displaying a taken-down community post', () => {
  const html = render(PostPreviewModal, { post: post({ community, approval: 2 }), asPage: true,
    setPost() {}, onClose() {}, onShare() {} });
  assert.match(html, /This post is unavailable/);
  assert.doesNotMatch(html, /A contribution/);
});
function assertAnonymous(html) { assert.match(html, /Anonymous member/); assert.doesNotMatch(html, /Alice|\/author|data-avatar-id="(?:author|undefined|null)"/); }

test('destination hides inside its community and on community-authored media', () => {
  const scoped = renderToStaticMarkup(React.createElement(CommunityPostScope.Provider,
    { value: community.entity_id }, React.createElement(PostDestination, { post: anonymous })));
  assert.doesNotMatch(scoped, /posted in/);
  assert.match(render(PostDestination, { post: anonymous }), /posted in/);
  const media = post({ community, content_type: 'cover_photo', entity: {
    id: community.entity_id, type: 'realm', details: { type: 'community', name: community.name },
  } });
  assert.doesNotMatch(render(PostDestination, { post: media }), /posted in/);
});

test('reaction buttons disappear for private nonmembers and remain for public visitors', () => {
  for (const component of [PostItem, PostPreviewModal]) {
    for (const is_private of [true, false]) {
      const value = post({ community: { ...community, is_private, is_member: false } });
      const props = component === PostItem
        ? { mp: value, isSharePreview: false }
        : { post: value, asPage: true, setPost() {}, onClose() {}, onShare() {} };
      const html = render(component, props);
      assert.equal(html.includes('aria-label="React"'), !is_private);
    }
  }
});

test('community destination identifies its kind and only shows earned verification', () => {
  for (const is_verified of [true, false, undefined]) {
    const html = render(PostDestination, { post: post({ community: { ...community, is_verified } }) });
    assert.match(html, /aria-label="Community"/);
    assert.equal(html.includes('aria-label="Verified community"'), is_verified === true);
    assert.match(html, /Garden Club/);
  }
});

test('community media updates retain their realm avatar and atomic community author name', () => {
  mediaModal = false;
  const mediaPost = post({
    community,
    content_type: 'cover_photo',
    entity: { id: 'community', type: 'realm', details: {
      id: 'realm-community', realm_id: 'realm-community', type: 'community',
      name: 'Garden Club', slug: 'garden-club', profile: '/community.jpg', is_verified: true,
    } },
  });
  const html = render(PostItem, { mp: mediaPost, isSharePreview: false });
  assert.match(html, /data-avatar-id="community"/);
  assert.match(html, /changed cover photo/);
  assert.match(html, /cl-community-name--compact/);
  assert.match(html, /aria-label="Community"/);
});
test('actual post card renders a null anonymous author without a profile identity', () => { assertAnonymous(render(PostItem, { mp: anonymous, isSharePreview: false })); });
test('media modal header renders the same anonymous identity', () => { mediaModal = true; try {
  assertAnonymous(render(PostItem, { mp: { ...anonymous, references: [{ reference_id: 'image', reference: '/photo.jpg', reference_media_type: 'image/jpeg' }] }, isSharePreview: false }));
}
finally {
  mediaModal = false;
} });
test('saved and full post previews accept null authors', () => { assertAnonymous(render(SavedPostItem, { savedPost: { id: 'save', post: anonymous } })); assertAnonymous(render(PostPreviewModal, { post: anonymous, asPage: true, setPost() { }, onClose() { }, onShare() { } })); });
test('server ownership retains edit and delete and community audience is not editable', () => { showMenus = true; try {
  const html = render(PostOptions, { post: anonymous, onProcess() { }, onFinish() { }, onError() { } });
  assert.match(html, /Edit post/);
  assert.match(html, /Delete/);
  assert.doesNotMatch(html, /Change audience|Report/);
  const other = render(PostOptions, { post: { ...anonymous, is_owner: false }, onProcess() { }, onFinish() { }, onError() { } });
  assert.doesNotMatch(other, /Edit post|Delete/);
  assert.match(other, /Report/);
}
finally {
  showMenus = false;
} });
test('real comment rows render anonymous without substituting the viewer', () => { commentRows = [{ comment_id: 'comment', text: 'Anonymous response', entity: null, is_anonymous: true, is_owner: true, created_at: '2026-10-25T00:00:00Z', post: 'post' }]; try {
  assertAnonymous(render(PostComment, { post_id: 'post', parent_id: null }));
}
finally {
  commentRows = [];
} });
test('ordinary user and page cards retain named author rendering', () => { assert.match(render(PostItem, { mp: post(), isSharePreview: true }), /Alice/); assert.match(render(PostItem, { mp: post({ entity: { id: 'page', type: 'realm', details: { slug: 'flower-shop', name: 'Flower Shop', profile: 'none' } } }), isSharePreview: true }), /Flower Shop/); });
test('search, shared-moment, and moderation previews preserve anonymous presentation', () => {
  assertAnonymous(render(ContentCard, {
    post: { ...anonymous, author: null, likes_count: 0, comments_count: 0 },
    onOpen() { },
  }));
  assertAnonymous(render(SharedPostCard, { post: anonymous }));
  assertAnonymous(render(RemovedPostPreview, {
    content: { type: 'post', ...anonymous, is_removed: true },
  }));
});
test('community destination is distinct from ordinary tags and private audience is accurate', () => {
  const { posts } = require('./fixtures/community-stage1.json');
  const named = render(PostItem, { mp: posts.find(post => post.post_id === 'named-community'), isSharePreview: true });
  assert.match(named, /posted in/);
  assert.doesNotMatch(named, /is with/);
  const mixed = render(PostItem, { mp: posts.find(post => post.post_id === 'anonymous-owner'), isSharePreview: true });
  assert.match(mixed, /is with/);
  assert.match(mixed, /The Garden Studio/);
  assert.match(mixed, /posted in/);
  const privatePost = render(PostItem, { mp: posts.find(post => post.post_id === 'anonymous-visitor'), isSharePreview: true });
  assert.match(privatePost, /aria-label="Private community"/);
  assert.doesNotMatch(privatePost, /aria-label="Public"/);
});
test('existing anonymous owner editor gives fresh attachments anonymous upload context', async () => {
  editUploads = [];
  render(EditPost, { post: anonymous, onClose() { } });
  await React.Children.toArray(editFooter.props.children).at(-1).props.onClick();
  assert.equal(editUploads.length, 1);
  assert.deepEqual(editUploads[0].context, { community_entity_id: community.entity_id, is_anonymous: true });
  editUploads = [];
  render(EditPost, { post: post(), onClose() { } });
  await React.Children.toArray(editFooter.props.children).at(-1).props.onClick();
  assert.equal(editUploads.length, 1);
  assert.equal(editUploads[0].context, undefined);
});
test('community destination without a slug is readable and opens its canonical route', () => {
  const html = render(PostDestination, { post: { ...anonymous, community: { ...community, slug: null } } });
  assert.match(html, /posted in/);
  assert.match(html, /Garden Club/);
  assert.match(html, /href="\/realm-community"/);
});
test('anonymous feed views are recorded without inventing an author', () => {
  const { render: mount, cleanup } = require('@testing-library/react');
  inView = true;
  const check = (mp, pathname, ownerId) => {
    viewEvents = [];
    previewPath = pathname;
    resetHooks.forEach(reset => reset());
    const mounted = mount(React.createElement(PostItem, { mp, isSharePreview: false }));
    try {
      if (ownerId === null)
        assert.equal(viewEvents.length, 0);
      else {
        assert.ok(viewEvents.length > 0);
        assert.equal(viewEvents[0].id, mp.post_id);
        assert.equal(viewEvents[0].data.post_owner_id, ownerId);
      }
    }
    finally {
      mounted.unmount();
      cleanup();
    }
  };
  try {
    check({ ...anonymous, is_owner: false }, '/', '');
    check(anonymous, '/', '');
    check(anonymous, '/garden-club', null);
    check(post(), '/', 'author');
    check(post({ entity: { ...person, id: 'viewer' } }), '/viewer', null);
  }
  finally {
    inView = false;
    previewPath = '/fixture';
  }
});

test('Enter sends top-level comments and replies once and clears a successful draft', async () => {
  const { render: mount, cleanup, fireEvent, act } = require('@testing-library/react');
  for (const parentId of [null, 'parent-comment']) {
    commentSaves = [];
    resetHooks.forEach(reset => reset());
    let posted = 0;
    const mounted = mount(React.createElement(PostComment, {
      post_id: 'post', parent_id: parentId, onCommentPosted: () => posted++,
    }));
    try {
      const field = mounted.getByPlaceholderText(parentId ? 'Write a reply...' : 'Write a comment...');
      fireEvent.change(field, { target: { value: 'First line\nSecond line' } });
      fireEvent.keyDown(field, { key: 'Enter' });
      fireEvent.keyDown(field, { key: 'Enter', repeat: true });
      assert.equal(commentSaves.length, 1);
      assert.deepEqual(commentSaves[0].args, ['post', parentId, 'First line\nSecond line', null]);
      await act(async () => { commentSaves[0].resolve(); });
      assert.equal(field.value, '');
      assert.equal(posted, 1);
    } finally {
      mounted.unmount();
      cleanup();
    }
  }
});

test('Shift+Enter retains the browser newline behavior; IME and empty drafts never send', () => {
  const { render: mount, cleanup, fireEvent } = require('@testing-library/react');
  commentSaves = [];
  resetHooks.forEach(reset => reset());
  const mounted = mount(React.createElement(PostComment, { post_id: 'post', parent_id: null }));
  try {
    const field = mounted.getByPlaceholderText('Write a comment...');
    fireEvent.change(field, { target: { value: 'Draft' } });
    assert.equal(fireEvent.keyDown(field, { key: 'Enter', shiftKey: true }), true);
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    assert.equal(commentSaves.length, 0);
  } finally {
    mounted.unmount();
    cleanup();
  }
});

test('Enter chooses an active mention before sending and Shift+Enter still allows a newline', async () => {
  const { render: mount, cleanup, fireEvent, act, waitFor } = require('@testing-library/react');
  commentSaves = [];
  mentionPeople = [{ entity_id: 'mika', handle: 'mika', name: 'Mika Santos' }];
  resetHooks.forEach(reset => reset());
  const mounted = mount(React.createElement(PostComment, { post_id: 'post', parent_id: null }));
  try {
    const field = mounted.getByPlaceholderText('Write a comment...');
    await act(async () => {
      fireEvent.change(field, { target: { value: '@', selectionStart: 1 } });
    });
    await waitFor(() => assert.ok(mounted.getByText('@mika')));
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    assert.equal(field.value, '@');
    assert.equal(fireEvent.keyDown(field, { key: 'Enter', shiftKey: true }), true);
    fireEvent.keyDown(field, { key: 'Enter' });
    assert.equal(field.value, '@mika ');
    assert.equal(commentSaves.length, 0);
  } finally {
    mentionPeople = [];
    mounted.unmount();
    cleanup();
  }
});
