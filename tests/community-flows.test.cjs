const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<html><body></body></html>', { url: 'https://fixture.test' });
Object.assign(global, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, CustomEvent: dom.window.CustomEvent });
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
for (const key of ['HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
  global[key] = dom.window[key];
}
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = callback => setTimeout(callback, 0);
global.cancelAnimationFrame = clearTimeout;
HTMLElement.prototype.scrollIntoView = () => {};
global.URL.createObjectURL = () => 'blob:fixture';
global.URL.revokeObjectURL = () => {};
localStorage.setItem('authtoken', 'fixture-token');
const root = path.join(__dirname, '../src');
const auth = { auth: true, user: { entity_id: 'human', userID: 'human-user', username: 'human' }, active_entity_context: { id: 'human', name: 'Human', profile: 'none' } };
const community = { realm_id: 'realm', entity_id: 'destination', name: 'Garden Club', slug: 'garden', profile: 'none', description: 'Grow together', is_member: true, is_private: true, my_role: 'owner', member_count: 2 };
let directory, detail, feed, requestRows, commentRows, files, uploads, saves, typing, reactions, invitations, navigations, closes, loadFeed, postActivityHandler;
let memberQuery, alerts = [], width = 1200;
const empty = { results: [], next: null, previous: null, count: 0 };
function reset() {
  directory = [{ ...community }]; detail = { ...community }; feed = []; requestRows = []; commentRows = []; files = [];
  uploads = []; saves = []; typing = []; reactions = []; invitations = []; navigations = []; closes = [];
  auth.active_entity_context.id = 'human';
  auth.auth = true;
  alerts = [];
  width = 1200;
  memberQuery = undefined;
  postActivityHandler = undefined;
  loadFeed = async () => ({ ...empty, results: feed });
}
reset();
const requests = {
  GetFeedEmojisRequest: async () => [],
  GetPostRequest: (...args) => loadFeed(...args),
  GetRealmMembersRequest: (...args) => memberQuery ? memberQuery(...args) : Promise.resolve(empty),
  CreatePostRequest: async payload => { saves.push(payload); return { data: { status: true } }; },
  UploadMediaRequest: async (...args) => { uploads.push(args); return { data: { result: [{ fileName: 'photo', fileType: 'image/jpeg', fileDetails: { data: '/uploaded.jpg' } }] } }; },
  GetRealmInviteRequest: async () => ({ result: requestRows }),
  CreateRealmInviteRequest: async payload => { invitations.push(payload); return { status: true }; },
  UpdateRealmInviteRequest: async payload => { invitations.push(payload); requestRows = requestRows.filter(row => row.invite_token !== payload.invite_token); return { status: true }; },
  GetCommentsRequest: async () => ({ ...empty, results: commentRows, count: commentRows.length }),
  NetworkOverviewRequest: async () => ({ connections: { results: [] }, following: { results: [] } }),
  SaveCommentRequest: async (...args) => { saves.push(args); return { status: true }; },
  CommentTypingBroadcastRequest: (...args) => typing.push(args),
  ReactionSaveRequest: async payload => reactions.push(payload),
  CommentReactionSaveRequest: async payload => reactions.push(payload),
  GetCommentReactionTotalRequest: async () => [],
  LottieJSONRequest: async () => null,
};
const api = {
  listCommunities: async query => ({ ...empty, results: directory.filter(row => (!query.joined || row.is_member) && (!query.search || row.name.toLowerCase().includes(query.search.toLowerCase()))) }),
  getCommunity: async () => ({ result: detail }),
  createCommunity: async input => ({ status: true, result: { ...community, ...input } }),
  joinCommunity: async () => { detail = { ...detail, is_member: !detail.is_private, request_pending: detail.is_private }; return { status: true }; },
  leaveCommunity: async (_id, cancelOnly = false) => { detail = { ...detail, is_member: cancelOnly ? detail.is_member : false, request_pending: false }; return { status: true, is_member: detail.is_member }; },
};
const plain = ({ children }) => React.createElement('div', null, children);
const original = Module._load;
Module._extensions['.ts'] = Module._extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
Module._extensions['.css'] = () => {};
Module._load = function(request, parent, isMain) {
  // The animation renderer ships as ESM. These CommonJS fixtures exercise
  // reaction behavior, so keep the browser canvas renderer out of the harness.
  if (request === '@lottiefiles/dotlottie-react') return { DotLottieReact: () => null };
  if (request === 'react-redux') return { useSelector: fn => fn({ authentication: auth, alerts: [], emojilist: [{ emoji_id: 'smile', emoji_content: ':)', priority: 1 }], screensizelistener: { W: width } }), useDispatch: () => () => {} };
  if (request === 'react-router-dom') return { useNavigate: () => value => navigations.push(value), useParams: () => ({ communityId: 'garden' }), useLocation: () => ({ pathname: '/realms/realm' }), Routes: plain, Route: () => null, Navigate: () => null };
  if (request === 'framer-motion') return { useInView: () => false, motion: new Proxy({}, { get: (_, tag) => React.forwardRef(({ children, className, onClick, id }, ref) => React.createElement(tag, { className, onClick, id, ref }, children)) }) };
  if (request === '@/reusables/design') return { Icon: () => null, Avatar: ({ name }) => { assert.equal(typeof name, 'string'); return React.createElement('span', null, name.split(' ')[0]); }, Card: plain, Btn: ({ children, onClick, disabled }) => React.createElement('button', { onClick, disabled }, children), PageFlag: () => null, BotFlag: () => null };
  if (request === '@/reusables/hooks/requests') return requests;
  if (request === '@/reusables/hooks/communityRequests') return api;
  if (request === '@/reusables/hooks/realmLifecycleRequests') return {};
  if (request === '@/reusables/hooks/errormessages') return { resolveErrorMessage: (error, fallback) => error.message || fallback, notifyRequestError(error, fallback) { alerts.push(error.message || fallback); } };
  if (request === '@/reusables/hooks/pickFiles') return { pickFiles: async () => files };
  if (request === '@/reusables/hooks/useDragAndDrop') return { useDragAndDrop: () => ({ dragHandlers: {}, isDragging: false }) };
  if (request === '@/reusables/hooks/useLinkPreview') return { useLinkPreview: () => ({ dismiss() {} }) };
  if (request === '@/reusables/hooks/reusable') return { getActiveAvatar: () => ({ name: 'Human', src: undefined }), timeSince: () => 'Now' };
  if (request === '@/reusables/hooks/hashtags') return { useHashtagNavigation: () => ({}) };
  if (request === '@/reusables/hooks/postRealtime') return { usePostActivityStream(postId, enabled, handler) { if (enabled) postActivityHandler = handler; } };
  if (request === '@/reusables/hooks/localforagehelper') return { getLottieData: async () => null, persistLottieData() {} };
  if (request === '@/redux/actions/states') return { commentsliststate: empty, postsliststate: empty };
  if (request.endsWith('/ProfileCoverContainer')) return { __esModule: true, default: props => React.createElement('div', { className: 'cl-profile-cover', 'data-realm-type': props.realm_type }, props.coverphoto && props.coverphoto !== 'none' ? React.createElement('img', { src: props.coverphoto, alt: '' }) : null) };
  if (request.endsWith('/ProfilePicContainer')) return { __esModule: true, default: props => React.createElement('span', { 'data-profile-photo': props.realm_id, 'data-realm-type': props.realm_type }, props.name) };
  if (request === '@/app/reusables/Modal') return { __esModule: true, default: props => props.component };
  if (request === '@/app/reusables/HashtagField') return { __esModule: true, default: plain };
  if (request === '@/app/tabs/messenger/partials/MessageContent') return { __esModule: true, default: ({ content }) => React.createElement('span', null, content) };
  if (/(?:PostItem|PostMediaPreview|LinkPreviewCard|ContactMember|RealmMembers|InvitePeople|MessageContent|CommentOptions|PostCommentLoader|Dashboard|Details|Media|Members|Followers|EditPost|ChangePostAudience|EditTagsModal|ReportModal)$/.test(request)) return { __esModule: true, default: () => null };
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return original.call(this, request, parent, isMain);
};
const { render, fireEvent, waitFor, act, cleanup, within } = require('@testing-library/react');
const Communities = require('../src/app/tabs/communities/Communities.tsx').default;
const Profile = require('../src/app/tabs/communities/CommunityProfile.tsx').default;
const { NewPostModal } = require('../src/app/widgets/modals/CreatePost/NewPostModal.tsx');
const Comments = require('../src/app/widgets/items/PostComment.tsx').default;
const Emojis = require('../src/app/reusables/PostEmojis.tsx').default;
const InteractionMenu = require('../src/app/reusables/CommunityInteractionMenu.tsx').default;
const CreateCommunity = require('../src/app/widgets/modals/CreateCommunityModal.tsx').default;
const PostDestination = require('../src/app/reusables/PostDestination.tsx').default;
const SearchRealmCard = require('../src/app/tabs/search/partials/RealmCard.tsx').default;
const CommunityRequests = require('../src/app/widgets/invites/CommunityRequests.tsx').default;
const PublicServerItem = require('../src/app/widgets/items/PublicServerItem.tsx').default;
const ManageRealm = require('../src/app/tabs/realms/manage/ManageRealm.tsx').default;
const PostOptions = require('../src/app/tabs/profile/user/PostOptions.tsx').default;
const composerProps = { community, toShare: false, withImage: false, setcreateposttext() {}, getpostprocess() {}, onclose: value => closes.push(value) };
test.afterEach(cleanup);

test('community cards request and cancel membership directly without navigating', async () => {
  reset();
  directory = [{ ...community, is_member: false, request_pending: false, my_role: null }];
  detail = directory[0];
  const screen = render(React.createElement(Communities));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Request to join', exact: true })));
  fireEvent.click(screen.getByRole('button', { name: 'Request to join', exact: true }));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Cancel request' })));
  assert.deepEqual(navigations, []);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Request to join', exact: true })));
  assert.equal(detail.request_pending, false);
  assert.deepEqual(navigations, []);
});

test('private server cards cancel and restore requests without reloading', async () => {
  reset();
  const screen = render(React.createElement(PublicServerItem, { flexed: false,
    mp: { id: 'server', realm_id: 'server', entity: 'server-entity', name: 'Private server',
      type: 'server', is_private: true, request_pending: true, is_member: false, members: 4 } }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Request to join' })));
  assert.deepEqual(invitations[0], { realm_id: 'server', status: 'revoked' });
  fireEvent.click(screen.getByRole('button', { name: 'Request to join' }));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Cancel request' })));
  assert.deepEqual(invitations[1], { realm_id: 'server', kind: 'request' });
});

test('community member names link to their entity profiles with bold identity markers', async () => {
  reset();
  memberQuery = async () => ({ ...empty, results: [
    { member_id: 'person', role: 'member', entity: { id: 'person', type: 'user', details: {
      first_name: 'Mika', last_name: 'Santos', username: 'mika', is_badged: true } } },
    { member_id: 'page', role: 'member', entity: { id: 'page', type: 'realm', details: {
      name: 'Garden Page', slug: 'garden-page', type: 'page', is_verified: true } } },
    { member_id: 'bot', role: 'member', entity: { id: 'bot', type: 'bot', details: {
      name: 'Garden Bot', handle: 'garden-bot' } } },
  ] });
  const screen = render(React.createElement(Profile));
  await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Members', exact: true })));
  fireEvent.click(screen.getByRole('button', { name: 'Members', exact: true }));
  await waitFor(() => assert.ok(screen.queryByRole('link', { name: /Mika Santos/ })));
  for (const [name, path] of [['Mika Santos', '/mika'], ['Garden Page', '/garden-page'], ['Garden Bot', '/garden-bot']]) {
    const link = screen.getByRole('link', { name: new RegExp(name) });
    assert.equal(link.getAttribute('href'), path);
    assert.ok(link.className.includes('tw-font-semibold'));
    fireEvent.click(link);
    assert.equal(navigations.at(-1), path);
  }
  assert.ok(screen.getByRole('link', { name: /Mika Santos/ }).querySelector('svg'));
});

test('sharing supports community destination and anonymous identity', async () => {
  reset();
  const screen = render(React.createElement(NewPostModal, {
    ...composerProps, community: undefined, toShare: true,
    sharePreviewData: { post_id: 'original' },
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Post in' }));
  fireEvent.click(await screen.findByRole('radio', { name: /Garden Club/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Post anonymously' }));
  assert.equal(screen.getByRole('button', { name: 'Audience' }).disabled, true);
  fireEvent.click(screen.getByRole('button', { name: 'Write' }));
  assert.ok(screen.getByRole('heading', { name: 'Post to share' }));
  assert.equal(screen.queryByRole('button', { name: 'Add photo/video' }), null);
  await waitFor(() => assert.equal(screen.getByRole('button', { name: 'Share', exact: true }).disabled, false));
  fireEvent.click(screen.getByRole('button', { name: 'Share', exact: true }));
  await waitFor(() => assert.equal(saves.length, 1));
  assert.equal(saves[0].community_entity_id, 'destination');
  assert.equal(saves[0].is_anonymous, true);
  assert.equal(saves[0].content.isShared, true);
  cleanup();
});

test('composer keeps its draft when settings replace the Write panel', async () => {
  reset();
  const screen = render(React.createElement(NewPostModal, { ...composerProps, community: undefined }));
  try {
    const caption = screen.getByRole('textbox', { name: 'Write your post' });
    fireEvent.change(caption, { target: { value: 'Keep this draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Audience' }));
    assert.equal(screen.queryByRole('textbox', { name: 'Write your post' }), null);
    fireEvent.click(screen.getByRole('radio', { name: /Contacts only/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Tags' }));
    assert.ok(screen.getByText('Find people to tag'));
    fireEvent.click(screen.getByRole('button', { name: 'Write' }));
    assert.equal(screen.getByRole('textbox', { name: 'Write your post' }).value, 'Keep this draft');
    assert.ok(screen.getByText('Contacts only'));
  } finally { cleanup(); }
});

test('Post in reveals the timeline only after the final community page', async () => {
  reset();
  const list = api.listCommunities;
  let finish;
  api.listCommunities = ({ page }) => page === 1
    ? Promise.resolve({ results: [], next: 'page=2' })
    : new Promise(resolve => { finish = resolve; });
  try {
    const screen = render(React.createElement(NewPostModal, { ...composerProps, community: undefined }));
    fireEvent.click(screen.getByRole('button', { name: 'Post in' }));
    await waitFor(() => assert.equal(typeof finish, 'function'));
    assert.ok(screen.getByRole('status', { name: 'Loading post destinations' }));
    assert.equal(screen.queryByText('Your timeline'), null);
    await act(async () => finish({ results: [community], next: null }));
    assert.ok(screen.getByRole('radio', { name: /Your timeline/ }));
    assert.ok(screen.getByRole('radio', { name: /Garden Club/ }));
  } finally { api.listCommunities = list; cleanup(); }
});

test('other profile composers keep community destinations unavailable', async () => {
  reset();
  const { CommunityDestinationAllowed } = require('../src/app/reusables/CommunityPostScope.ts');
  const screen = render(React.createElement(CommunityDestinationAllowed.Provider, { value: false },
    React.createElement(NewPostModal, { ...composerProps, community: undefined, toShare: true,
      sharePreviewData: { post_id: 'private', community } })));
  assert.equal(screen.getByRole('button', { name: 'Post in' }).disabled, true);
  assert.ok(screen.getByText('Open the community to share this private post.'));
  assert.equal(screen.getByRole('button', { name: 'Share', exact: true }).disabled, true);
  cleanup();
});

test('private server discovery offers requests instead of immediate membership', () => {
  reset();
  let requested = false;
  const screen = render(React.createElement(SearchRealmCard, {
    realm: { ...community, realm_type: 'server', is_member: false, display_name: community.name,
      members_count: 2, followers_count: 0 },
    onOpen() {}, onToggleFollow() {}, onJoinGroup: () => { requested = true; },
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Request to join' }));
  assert.equal(requested, true);
  cleanup();
});

test('directory searches and opens actual communities without switching identity', async () => {
  reset(); const screen = render(React.createElement(Communities));
  await waitFor(() => assert.ok(screen.queryByText('Garden Club')));
  fireEvent.click(screen.getByText('Garden Club')); assert.deepEqual(navigations, ['/garden']);
  fireEvent.change(screen.getByLabelText('Search communities'), { target: { value: 'missing' } });
  await waitFor(() => assert.ok(screen.queryByText('No communities found.')));
  assert.equal(auth.active_entity_context.id, 'human'); cleanup();
});

test('Discover is first and selected by default and private cards request approval', async () => {
  reset();
  const screen = render(React.createElement(Communities));
  await waitFor(() => assert.ok(screen.queryByText('Garden Club')));
  const tabs = within(screen.getByRole('navigation', { name: 'Community directory' })).getAllByRole('button');
  assert.equal(tabs[0].textContent, 'Discover');
  assert.equal(tabs[0].getAttribute('aria-current'), 'page');
  assert.equal(tabs[1].textContent, 'Your communities');
  cleanup();
});

test('shared-post options escape clipping and community tags stay out of Edit tags', async () => {
  reset();
  const screen = render(React.createElement('div', { className: 'cl-redesign' },
    React.createElement('div', { 'data-testid': 'clipped', style: { height: 60, overflow: 'hidden' } },
      React.createElement(PostOptions, {
        post: { post_id: 'shared', is_owner: true, community,
          tagging: [{ post_tag_id: 'destination', entity: { id: community.entity_id, type: 'realm', details: { type: 'community', name: community.name } } }] },
        onProcess() {}, onFinish() {}, onError() {},
      }),
    ),
  ));
  fireEvent.click(screen.getByRole('button', { name: 'Post options' }));
  await waitFor(() => assert.ok(screen.queryByText('Edit post')));
  const menu = screen.container.querySelector('.cl-post-options-menu');
  assert.equal(screen.getByTestId('clipped').contains(menu), false);
  assert.equal(menu.style.position, 'fixed');
  assert.equal(screen.queryByText('Edit tags'), null);
  fireEvent.mouseDown(menu);
  assert.ok(screen.queryByText('Edit post'));
  fireEvent.scroll(menu);
  assert.ok(screen.queryByText('Edit post'));
  fireEvent.resize(window);
  assert.equal(screen.queryByText('Edit post'), null);
  fireEvent.click(screen.getByRole('button', { name: 'Post options' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.equal(screen.queryByText('Edit post'), null);
  fireEvent.click(screen.getByRole('button', { name: 'Post options' }));
  fireEvent.mouseDown(document.body);
  assert.equal(screen.queryByText('Edit post'), null);
  cleanup();
});

test('guest community profiles keep public posts and show authentication actions', async () => {
  reset();
  auth.auth = false;
  detail = { ...community, is_private: false, is_member: false, my_role: null };
  try {
    const screen = render(React.createElement(Profile));
    await waitFor(() => assert.ok(screen.queryByRole('button', { name: 'Login', exact: true })));
    assert.ok(screen.getByRole('button', { name: 'Sign up' }));
    assert.equal(screen.queryByRole('button', { name: 'Join community' }), null);
    assert.equal(screen.queryByRole('button', { name: 'Manage realm' }), null);
    assert.equal(screen.queryByRole('button', { name: 'About', exact: true }), null);
    assert.equal(screen.queryByPlaceholderText('Share something with Garden Club…'), null);
  } finally { cleanup(); auth.auth = true; }
});

test('leaving confirms first and membership failures use the global alert', async () => {
  reset();
  const original = api.leaveCommunity;
  let attempts = 0;
  api.leaveCommunity = async () => { attempts++; throw new Error('Transfer ownership before leaving this community.'); };
  try {
    const screen = render(React.createElement(Profile));
    await waitFor(() => assert.ok(screen.queryByText('Leave community')));
    fireEvent.click(screen.getByText('Leave community'));
    assert.ok(screen.getByText('Leave community?'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }));
    assert.equal(attempts, 0);
    fireEvent.click(screen.getByText('Leave community'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Leave community', exact: true }).at(-1));
    await waitFor(() => assert.equal(alerts.length, 1));
    assert.equal(attempts, 1);
    assert.equal(screen.queryByText('Transfer ownership before leaving this community.'), null);
    assert.equal(screen.queryByRole('alert'), null);
  } finally { api.leaveCommunity = original; cleanup(); }
});

test('public nonmembers can comment while private nonmembers have no interaction controls', async () => {
  for (const is_private of [false, true]) {
    reset();
    const destination = { ...community, is_member: false, is_private };
    const screen = render(React.createElement(React.Fragment, null,
      React.createElement(Comments, { community: destination, post_id: 'visitor-post', parent_id: null }),
      React.createElement(Emojis, { community: destination, post_id: 'visitor-post', onProcessEmojiSelection() {}, onSuccessEmojiSelection() {} }),
    ));
    assert.equal(Boolean(screen.queryByPlaceholderText('Write a comment...')), !is_private);
    assert.equal(Boolean(screen.queryByRole('group', { name: 'Choose a reaction' })), !is_private);
    cleanup();
  }
});

test('mobile profile omits About and a full member reload clears stale rows', async () => {
  reset();
  width = 390;
  const first = { member_id: 'member', role: 'member', entity: { id: 'mika', details: { name: 'Mika Santos', profile: 'none' } } };
  let finish;
  memberQuery = () => new Promise(resolve => { finish = resolve; });
  try {
    const screen = render(React.createElement(Profile));
    await waitFor(() => assert.ok(screen.queryByText('Leave community')));
    assert.equal(screen.queryByRole('button', { name: 'About', exact: true }), null);
    fireEvent.click(screen.getByRole('button', { name: 'Members', exact: true }));
    assert.ok(screen.getByRole('status', { name: 'Loading members' }));
    await act(async () => finish({ ...empty, results: [first] }));
    assert.ok(screen.getByText('Mika Santos'));
    fireEvent.click(screen.getByRole('button', { name: 'Posts', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Members', exact: true }));
    assert.ok(screen.getByRole('status', { name: 'Loading members' }));
    assert.equal(screen.queryByText('Mika Santos'), null);
    await act(async () => finish(empty));
  } finally { memberQuery = undefined; cleanup(); }
});

test('creating a community requires a nonblank, unreserved profile link', async () => {
  reset();
  let created;
  const screen = render(React.createElement(CreateCommunity, {
    onClose() {}, onCreated: community => { created = community; },
  }));
  try {
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Garden Club' } });
    const submit = screen.getByRole('button', { name: 'Create community', exact: true });
    assert.equal(submit.disabled, true);
    const slug = screen.getByLabelText('Profile link');
    fireEvent.change(slug, { target: { value: '   ' } });
    assert.equal(submit.disabled, true);
    fireEvent.change(slug, { target: { value: 'communities' } });
    assert.equal(submit.disabled, true);
    fireEvent.change(slug, { target: { value: 'garden-club' } });
    assert.equal(submit.disabled, false);
    fireEvent.click(submit);
    await waitFor(() => assert.equal(created?.slug, 'garden-club'));
  } finally {
    cleanup();
  }
});

test('post destinations use canonical profile links', () => {
  reset();
  const screen = render(React.createElement(PostDestination, { post: { community, tagging: [] } }));
  const link = screen.getByRole('link', { name: /Garden Club/ });
  assert.equal(link.getAttribute('href'), '/garden');
  fireEvent.click(link);
  assert.deepEqual(navigations, ['/garden']);
  cleanup();
});

test('community search cards open profiles without chat, join or follow actions', () => {
  reset();
  let opened = false;
  const screen = render(React.createElement(SearchRealmCard, {
    realm: { ...community, realm_type: 'community', display_name: community.name,
      entity_id: community.entity_id, members_count: 2, followers_count: 0 },
    onOpen: () => { opened = true; },
    onJoinGroup: () => assert.fail('Community cannot join as a chat'),
    onToggleFollow: () => assert.fail('Community cannot be followed'),
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Open', exact: true }));
  assert.equal(opened, true);
  assert.equal(screen.queryByText('Open chat'), null);
  assert.equal(screen.queryByText('Follow'), null);
  cleanup();
});

test('post identity menu synchronizes comments and reaction requests', async () => {
  reset();
  const postId = 'identity-menu-post';
  const screen = render(React.createElement(React.Fragment, null,
    React.createElement(Comments, { community, post_id: postId, parent_id: null }),
    React.createElement(InteractionMenu, { post: { community, post_id: postId } }),
    React.createElement(Emojis, { community, post_id: postId,
      onProcessEmojiSelection() {}, onSuccessEmojiSelection() {} }),
  ));
  try {
    fireEvent.keyDown(screen.getByRole('button', { name: 'Interact as Human' }), { key: 'Enter' });
    const anonymousOption = await screen.findByRole('menuitemradio', { name: 'Anonymous', exact: true });
    fireEvent.click(anonymousOption);
    assert.equal(screen.getByRole('switch', { name: 'React or comment anonymously' }).checked, true);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: ':)', exact: true })));
    assert.equal(reactions[0].is_anonymous, true);
    fireEvent.click(screen.getByRole('switch', { name: 'React or comment anonymously' }));
    assert.ok(screen.getByRole('button', { name: 'Interact as Human' }));
  } finally {
    cleanup();
  }
});

test('private profile immediately clears after membership loss and does not refetch its feed', async () => {
  reset(); let feedCalls = 0; loadFeed = async () => { feedCalls++; return empty; };
  const screen = render(React.createElement(Profile));
  await waitFor(() => assert.ok(screen.queryByText('Leave community')));
  await waitFor(() => assert.equal(feedCalls, 1));
  const before = feedCalls; detail = { ...community, is_member: false, my_role: null };
  act(() => document.dispatchEvent(new CustomEvent('community-changed', { detail: { realm_id: 'realm' } })));
  assert.ok(!screen.queryByText('Leave community'), 'Membership controls clear immediately');
  await waitFor(() => assert.ok(screen.queryByText('This community is private')));
  assert.equal(feedCalls, before); cleanup();
});

test('community profile reuses the profile composer and opens Photos/Videos with a protected destination', async () => {
  reset();
  const screen = render(React.createElement(Profile));
  await waitFor(() => assert.ok(screen.queryByPlaceholderText('Share something with Garden Club…')));
  fireEvent.click(screen.getByRole('button', { name: 'Photos/Videos', exact: true }));
  const add = await screen.findByRole('button', { name: 'Add photo/video' });
  assert.equal(document.activeElement, add);
  fireEvent.click(screen.getByRole('button', { name: 'Post in', exact: true }));
  assert.ok(await screen.findByRole('img', { name: 'Fixed destination' }));
  assert.equal(screen.queryByRole('radio', { name: /Your timeline/ }), null);
  cleanup();
});

test('community profile uses the user profile shell and existing loading states without a back header', async () => {
  reset();
  const originalGet = api.getCommunity;
  let finishProfile;
  let finishPosts;
  api.getCommunity = () => new Promise(resolve => { finishProfile = resolve; });
  loadFeed = () => new Promise(resolve => { finishPosts = resolve; });
  try {
    const screen = render(React.createElement(Profile));
    assert.ok(screen.container.querySelector('#div_loader_request'));
    assert.equal(screen.queryByRole('button', { name: /Communities/ }), null);
    await act(async () => finishProfile({ status: true, result: detail }));
    await waitFor(() => assert.ok(screen.queryByText('Leave community')));
    assert.equal(screen.queryByRole('button', { name: 'About', exact: true }), null);
    assert.ok(screen.getByText('About this community'));
    for (const selector of ['.cl-profile-page__shell', '.cl-profile-page__hero',
      '.cl-profile-picrow', '.cl-profile-identity', '.cl-profile-page__content',
      '.cl-profile-page__sidebar', '.cl-profile-page__feed']) {
      assert.ok(screen.container.querySelector(selector), selector);
    }
    assert.equal(screen.queryByRole('button', { name: /Communities/ }), null);
    assert.equal(screen.container.querySelector('.cl-profile-cover').dataset.realmType, 'community');
    assert.equal(screen.container.querySelector('[data-profile-photo]').dataset.realmType, 'community');
    assert.ok(screen.container.querySelector('.react-loading-skeleton'));
    await waitFor(() => assert.equal(typeof finishPosts, 'function'));
    await act(async () => finishPosts(empty));
    await waitFor(() => assert.ok(screen.queryByText('No Posts yet')));
  } finally {
    api.getCommunity = originalGet;
    cleanup();
  }
});

test('uploaded covers render as images in the directory and profile', async () => {
  reset();
  const cover = 'https://media.example.test/community/cover photo (1).jpg';
  directory = [{ ...community, cover_photo: cover }];
  detail = { ...community, cover_photo: cover };
  try {
    const directoryScreen = render(React.createElement(Communities));
    await waitFor(() => assert.ok(directoryScreen.queryByText('Garden Club')));
    const cardCover = directoryScreen.container.querySelector('.cl-community-card-cover img');
    assert.ok(cardCover, 'Directory cover uses an image element');
    assert.equal(cardCover.getAttribute('src'), cover);
    cleanup();

    const profileScreen = render(React.createElement(Profile));
    await waitFor(() => assert.ok(profileScreen.queryByText('Leave community')));
    const profileCover = profileScreen.container.querySelector('.cl-profile-cover img');
    assert.ok(profileCover, 'Profile cover uses an image element');
    assert.equal(profileCover.getAttribute('src'), cover);
  } finally {
    cleanup();
  }
});

test('anonymous composer submits exact destination and upload context before publication', async () => {
  reset(); files = [new dom.window.File(['photo'], 'photo.jpg', { type: 'image/jpeg' })];
  const screen = render(React.createElement(NewPostModal, { ...composerProps, withImage: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Post in' }));
  await screen.findByRole('img', { name: 'Fixed destination' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Post anonymously' }));
  assert.equal(screen.queryByRole('textbox', { name: 'Write your post' }), null);
  fireEvent.click(screen.getByRole('button', { name: 'Write' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Write your post' }), { target: { value: 'A private contribution' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add photo/video' })));
  fireEvent.click(screen.getByRole('button', { name: 'Post', exact: true }));
  await waitFor(() => assert.equal(saves.length, 1));
  assert.equal(saves[0].community_entity_id, 'destination'); assert.equal(saves[0].is_anonymous, true);
  assert.deepEqual(uploads[0][3], { community_entity_id: 'destination', is_anonymous: true });
  assert.equal(uploads[0][4], 'fixture-token'); assert.equal(saves[0].otherEntityID, null);
  assert.equal(auth.active_entity_context.id, 'human'); cleanup();
});

test('publishing shows a modal loading status until the request completes', async () => {
  reset();
  const originalCreate = requests.CreatePostRequest;
  let complete;
  requests.CreatePostRequest = () => new Promise(resolve => { complete = resolve; });
  try {
    const screen = render(React.createElement(NewPostModal, composerProps));
    fireEvent.change(screen.getByRole('textbox', { name: 'Write your post' }), {
      target: { value: 'A community post' },
    });
    await waitFor(() => assert.equal(screen.getByRole('button', { name: 'Post', exact: true }).disabled, false));
    fireEvent.click(screen.getByRole('button', { name: 'Post', exact: true }));
    assert.ok(screen.getByRole('status', { name: 'Publishing post' }));
    assert.equal(screen.getByRole('button', { name: 'Post', exact: true }).disabled, true);
    await waitFor(() => assert.equal(typeof complete, 'function'));
    await act(async () => complete({ data: { status: true } }));
    assert.equal(screen.queryByRole('status', { name: 'Publishing post' }), null);
  } finally {
    requests.CreatePostRequest = originalCreate;
    cleanup();
  }
});

test('typing excludes self before anonymous masking and retains anonymous peers', () => {
  reset();
  auth.active_entity_context.id = 'acting-page';
  const screen = render(React.createElement(Comments, {
    community, post_id: 'typing-post', parent_id: null, realtime: true,
  }));
  try {
    act(() => postActivityHandler({ event_type: 'typing', is_anonymous: true,
      is_self: true, entity: null, parent_id: null }));
    assert.equal(screen.queryByText(/is typing/), null);
    act(() => postActivityHandler({ event_type: 'typing', is_anonymous: true,
      entity: { entity_id: 'acting-page' }, parent_id: null }));
    assert.equal(screen.queryByText(/is typing/), null);
    act(() => postActivityHandler({ event_type: 'typing', is_anonymous: true,
      entity: null, parent_id: null }));
    assert.ok(screen.getByText('Anonymous member is typing...'));
  } finally {
    cleanup();
  }
});

test('anonymous replies reuse the top-level identity without another toggle', async () => {
  for (const parent_id of [null, 'parent']) {
    reset(); const screen = render(React.createElement(Comments, { community, post_id: 'post', parent_id }));
    if (!parent_id) {
      const identity = screen.getByRole('switch', { name: 'React or comment anonymously' });
      if (!identity.checked) fireEvent.click(identity);
    } else {
      assert.equal(screen.queryByRole('switch', { name: 'React or comment anonymously' }), null);
    }
    assert.ok(screen.queryByText('Attach photo or video') === null);
    const field = screen.getByPlaceholderText(parent_id ? 'Write a reply...' : 'Write a comment...');
    fireEvent.change(field, { target: { value: 'Anonymous response' } });
    fireEvent.keyDown(field, { key: 'Enter', code: 'Enter' });
    await waitFor(() => assert.equal(saves.length, 1));
    assert.deepEqual(saves[0], ['post', parent_id, 'Anonymous response', null, true]);
    assert.deepEqual(typing[0], ['post', parent_id, true]); cleanup();
  }
});

test('one comment switch controls reactions without options in the emoji picker', async () => {
  reset(); let completed = 0;
  const props = { community, post_id: 'shared-identity-post', reaction: 'old', viewerReactionIsAnonymous: false, onProcessEmojiSelection() {}, onSuccessEmojiSelection() { completed++; } };
  const screen = render(React.createElement(React.Fragment, null,
    React.createElement(Comments, { community, post_id: props.post_id, parent_id: null }),
    React.createElement(Emojis, props)));
  assert.ok(screen.queryByLabelText('React as') === null);
  fireEvent.click(screen.getByRole('switch', { name: 'React or comment anonymously' }));
  await act(async () => fireEvent.click(screen.getByText(':)')));
  assert.equal(reactions[0].is_anonymous, true);
  fireEvent.click(screen.getByRole('switch', { name: 'React or comment anonymously' }));
  await act(async () => fireEvent.click(screen.getByText(':)')));
  assert.equal(reactions[1].is_anonymous, false); assert.equal(completed, 2); cleanup();
});

test('join-request approval uses its invite token and refreshes members', async () => {
  reset(); requestRows = [{ invite_token: 'request-token', target_entity: { id: 'new', details: { first_name: 'New', last_name: 'Member' } } }];
  const screen = render(React.createElement(CommunityRequests, { realmId: 'realm' }));
  await waitFor(() => assert.ok(screen.queryByText('Approve')));
  fireEvent.click(screen.getByText('Approve'));
  await waitFor(() => assert.deepEqual(invitations, [{ invite_token: 'request-token', status: 'accepted' }]));
  await waitFor(() => assert.ok(screen.queryByText('No pending requests.'))); cleanup();
});

test('community manage header passes a plain avatar name and renders shared markers', () => {
  reset(); const html = renderToStaticMarkup(React.createElement(ManageRealm, { realm: { ...community, id: 'realm', entity: 'destination', type: 'community', is_admin: true, is_verified: true } }));
  assert.match(html, /Garden Club/); assert.match(html, /Verified community/); assert.match(html, /aria-label="Community"/);
});

test('membership signals never retarget an anonymous draft to the timeline', async () => {
  reset();
  const screen = render(React.createElement(NewPostModal, composerProps));
  fireEvent.click(screen.getByRole('button', { name: 'Post in' }));
  await screen.findByRole('img', { name: 'Fixed destination' });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Post anonymously' }));
  fireEvent.click(screen.getByRole('button', { name: 'Write' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Private draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Post in' }));
  await act(async () => document.dispatchEvent(new CustomEvent('community-changed', { detail: { realm_id: 'other-realm' } })));
  assert.ok(await screen.findByRole('img', { name: 'Fixed destination' }));
  await act(async () => document.dispatchEvent(new CustomEvent('community-changed', { detail: { realm_id: 'realm' } })));
  assert.ok(screen.getByRole('img', { name: 'Fixed destination' }));
  assert.equal(screen.getByRole('checkbox', { name: 'Post anonymously' }).checked, true);
  fireEvent.click(screen.getByRole('button', { name: 'Write' }));
  assert.equal(screen.getByRole('button', { name: 'Post', exact: true }).disabled, true);
  cleanup();
});

test('comment reactions follow the shared post anonymity switch', async () => {
  reset();
  const postId = 'comment-reaction-identity-post';
  commentRows = [{
    comment_id: 'identity-comment',
    post: postId,
    text: 'A community response',
    entity: null,
    is_anonymous: true,
    is_owner: true,
    community,
    parent_comment: null,
    attachment: null,
    preview: [],
    created_at: '2026-10-25T00:00:00Z',
    entity_reaction: null,
  }];
  try {
    const screen = render(React.createElement(Comments, {
      community,
      post_id: postId,
      parent_id: null,
    }));
    await waitFor(() => assert.ok(screen.queryByText('A community response')));
    const identity = screen.getByRole('switch', {
      name: 'React or comment anonymously',
    });
    const chooseReaction = async () => {
      const picker = screen.getByRole('group', { name: 'Choose a reaction' });
      await act(async () => {
        fireEvent.click(within(picker).getByRole('button', {
          name: ':)', exact: true,
        }));
      });
    };

    fireEvent.click(identity);
    await chooseReaction();
    assert.equal(reactions[0].comment_id, 'identity-comment');
    assert.equal(reactions[0].is_anonymous, true);

    fireEvent.click(identity);
    await chooseReaction();
    assert.equal(reactions[1].is_anonymous, false);
  } finally {
    cleanup();
  }
});

test('comment refresh replaces stored reaction identity with the server result', async () => {
  reset();
  commentRows = [{ comment_id: 'comment', post: 'post', text: 'Response', entity: null,
    is_anonymous: true, is_owner: true, community, parent_comment: null, attachment: null,
    created_at: '2026-10-25T00:00:00Z', preview: [], entity_reaction: 'old', entity_reaction_is_anonymous: true }];
  const originalSave = requests.CommentReactionSaveRequest;
  const methods = [];
  requests.CommentReactionSaveRequest = async (payload) => {
    methods.push(payload.method);
    commentRows = commentRows.map(row => ({ ...row, text: 'Server refreshed response', entity_reaction: 'smile', entity_reaction_is_anonymous: false }));
  };
  try {
    const screen = render(React.createElement(Comments, { community, post_id: 'post', parent_id: null }));
    await waitFor(() => assert.ok(screen.queryByText('Response')));
    const identity = screen.getByRole('switch', { name: 'React or comment anonymously' });
    if (identity.checked) fireEvent.click(identity);
    await act(async () => fireEvent.click(within(screen.getByRole('group', { name: 'Choose a reaction' })).getByRole('button', { name: ':)', exact: true })));
    await waitFor(() => assert.ok(screen.queryByText('Server refreshed response')));
    await act(async () => fireEvent.click(within(screen.getByRole('group', { name: 'Choose a reaction' })).getByRole('button', { name: ':)', exact: true })));
    assert.deepEqual(methods, ['PUT', 'DELETE']);
  } finally {
    requests.CommentReactionSaveRequest = originalSave;
    cleanup();
  }
});
