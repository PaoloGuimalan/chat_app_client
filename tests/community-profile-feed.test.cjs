const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<html><body></body></html>', { url: 'https://fixture.test' });
Object.assign(global, { window: dom.window, document: dom.window.document });
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
const auth = { auth: true, user: { entity_id: 'person', userID: 'person-account', username: 'person' }, active_entity_context: { id: 'acting-page' }, allowed_modules: [] };
const empty = { count: 0, results: [], next: null, previous: null };
const community = { realm_id: 'garden', entity_id: 'garden-entity', name: 'Garden Club', is_member: true, is_private: false };
let requests = [], inView = false, composer, composerShortcuts, momentCalls = 0, thoughtCalls = 0;
let profileHandle = 'ordinary-user', diaryRequests = [];
let followIsPending = false;
let profileRequests = [];
const originalLoad = Module._load;
const root = path.join(__dirname, '../src');
const plain = ({ children }) => React.createElement('div', null, children);
const motion = new Proxy({}, {
  get(target, tag) {
    return target[tag] ||= React.forwardRef(({ children, className }, ref) => React.createElement(tag, { className, ref }, children));
  },
});
Module._extensions['.ts'] = Module._extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
Module._load = function (request, parent, isMain) {
  if (request === '@/reusables/hooks/errormessages') return { notifyRequestError() {} };
  if (request === 'react-redux') return { useSelector: fn => fn({ authentication: auth, screensizelistener: { W: 1200 } }), useDispatch: () => () => {} };
  if (request === 'react-router-dom') return {
    useParams: () => ({ userID: profileHandle }),
    useLocation: () => ({ pathname: `/${profileHandle}` }),
    useNavigate: () => () => {},
    Link: ({ to, children }) => React.createElement('a', { href: to }, children),
    Routes: ({ children }) => React.Children.toArray(children)[0].props.element,
    Route: () => null,
    Navigate: () => null,
  };
  if (request === 'framer-motion') return { useInView: () => inView, motion };
  if (request === '@/reusables/hooks/requests') return {
    GetFeedEmojisRequest: async () => [],
    GetPostRequest: query => new Promise((resolve, reject) => requests.push({ query, resolve, reject })),
    GetDiaryTotalRequest: async (...args) => {
      diaryRequests.push(args);
      return { total_entries: 2, latest_entry: '2026-01-03', top_tags: [] };
    },
    FollowRealmRequest: async () => ({ is_pending: followIsPending }),
    GetProfileInfo: ({ userID }) => new Promise(resolve => profileRequests.push({ userID, resolve })),
    GetMomentRingsRequest: async () => { momentCalls++; return {}; },
    GetThoughtsRequest: async () => { thoughtCalls++; return {}; },
  };
  if (request === '@/redux/actions/states') return { postsliststate: empty };
  if (request === '@/redux/types') return { SET_EMOJIS_LIST: 'emojis' };
  if (request === '@/reusables/design') return { Card: plain, Avatar: () => null, Btn: plain, Icon: () => null, PageFlag: () => null, useTheme: () => ({ theme: 'light' }) };
  if (request === '@/reusables/design/primitives2') return { Avatar: () => null };
  if (request === './SubmissionsContainer') return { __esModule: true, default: () => null };
  if (request === './PostItem') return { __esModule: true, default: ({ mp }) => React.createElement('span', { 'data-member': String(mp.community?.is_member) }, mp.caption) };
  if (request === '@/app/reusables/loaders/PostItemLoader') return { __esModule: true, default: () => React.createElement('span', null, 'Loading post') };
  if (request === '@/app/reusables/ProfileComposerContent') return { __esModule: true, default: props => {
    composerShortcuts = props;
    return React.createElement('button', { onClick: () => props.onOpen(false) }, props.placeholder);
  } };
  if (request === '@/app/widgets/modals/CreatePost/NewPostModal') return { NewPostModal: props => { composer = props; return React.createElement('button', { onClick: props.getpostprocess }, 'Publish'); } };
  if (/(?:UploadProfileMedia|FullscreenImageViewer)$/.test(request)) return { __esModule: true, default: () => null };
  if (/(?:ProfileCoverContainer|SavesContainer|ArchivesContainer|ReportModal|ConfirmModal)$/.test(request)) return { __esModule: true, default: () => null };
  if (/^(?:\.\/diary\/Diary|\.\.\/communities\/CommunityProfile|\.\/user\/BotProfile)$/.test(request)) return { __esModule: true, default: () => null };
  if (request === '@/app/tabs/moments/ephemeral') return { MOMENTS_CHANGED_EVENT: 'moments', THOUGHTS_CHANGED_EVENT: 'thoughts' };
  if (request === '@/app/tabs/moments/Thoughts') return {};
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};
const { render, fireEvent, act, cleanup, waitFor } = require('@testing-library/react');
const PostsContainer = require('../src/app/tabs/profile/user/PostsContainer.tsx').default;
const ProfilePicContainer = require('../src/app/tabs/profile/user/ProfilePicContainer.tsx').default;
const RealmProfile = require('../src/app/tabs/profile/user/RealmProfile.tsx').default;
const Profile = require('../src/app/tabs/profile/user/Profile.tsx').default;
const ProfileContainer = require('../src/app/tabs/profile/ProfileContainer.tsx').default;
const props = extra => ({ community, ...extra });
const postPage = (caption, next = null, isMember = true) => ({ ...empty, count: 1, next, results: [{ post_id: caption, caption, date_posted: '2026-10-26', community: { ...community, is_member: isMember } }] });
afterEach(() => { cleanup(); requests = []; inView = false; composer = undefined; composerShortcuts = undefined; auth.active_entity_context.id = 'acting-page'; auth.auth = true; profileHandle = 'ordinary-user'; diaryRequests = []; followIsPending = false; profileRequests = []; });

test('failed community pages stop automatic paging and can retry the same page', async () => {
  const screen = render(React.createElement(PostsContainer, props()));
  await act(async () => requests[0].resolve(postPage('First page', '/page2')));
  inView = true;
  screen.rerender(React.createElement(PostsContainer, props()));
  assert.equal(requests.at(-1).query.page, 2);
  await act(async () => requests.at(-1).reject(new Error('Feed failed')));
  assert.equal(requests.length, 2);
  assert.equal(screen.queryByText('Feed failed'), null);
  fireEvent.click(screen.getByText('Try again'));
  assert.equal(requests.at(-1).query.page, 2);
  await act(async () => requests.at(-1).resolve(postPage('Second page')));
  assert.ok(screen.getByText('First page'));
  assert.ok(screen.getByText('Second page'));
});

test('community feed uses the acting identity and real destination without pretagging a profile', async () => {
  const screen = render(React.createElement(PostsContainer, props()));
  assert.deepEqual(requests[0].query, { current_user_id: 'acting-page', userID: 'garden', page: 1, range: 20 });
  assert.equal(screen.getAllByText('Loading post').length, 8);
  fireEvent.click(screen.getByText('Share something with Garden Club…'));
  assert.equal(composer.community, community);
  assert.equal(composer.profileInfo, undefined);
  await act(async () => requests[0].resolve(empty));
  assert.ok(screen.getByText('No Posts yet'));
  screen.rerender(React.createElement(PostsContainer, props({ community: { ...community, is_member: false } })));
  assert.equal(screen.queryByText('Share something with Garden Club…'), null);
  assert.equal(screen.queryByText('Publish'), null);
});

test('actor and destination changes clear community content and reject stale replies', async () => {
  const screen = render(React.createElement(PostsContainer, props()));
  await act(async () => requests[0].resolve(postPage('Old actor')));
  auth.active_entity_context.id = 'other-page';
  screen.rerender(React.createElement(PostsContainer, props()));
  assert.equal(screen.queryByText('Old actor'), null);
  assert.equal(requests.at(-1).query.current_user_id, 'other-page');
  const oldRequest = requests.at(-1);
  screen.rerender(React.createElement(PostsContainer, props({ community: { ...community, realm_id: 'other-garden' } })));
  await act(async () => oldRequest.resolve(postPage('Stale actor')));
  assert.equal(screen.queryByText('Stale actor'), null);
  assert.equal(requests.at(-1).query.userID, 'other-garden');
  await act(async () => requests.at(-1).resolve(postPage('Current garden')));
  assert.ok(screen.getByText('Current garden'));
});

test('publishing reloads page one and replaces old pages while rejecting pending pagination', async () => {
  const screen = render(React.createElement(PostsContainer, props()));
  await act(async () => requests[0].resolve(postPage('First page', '/page2')));
  inView = true;
  screen.rerender(React.createElement(PostsContainer, props()));
  assert.equal(requests.at(-1).query.page, 2);
  const pendingPage = requests.at(-1);
  fireEvent.click(screen.getByText('Share something with Garden Club…'));
  fireEvent.click(screen.getByText('Publish'));
  const reload = requests.at(-1);
  assert.equal(reload.query.page, 1);
  await act(async () => reload.resolve(postPage('Fresh first page')));
  await act(async () => pendingPage.resolve(postPage('Stale second page')));
  assert.equal(screen.queryByText('First page'), null);
  assert.equal(screen.queryByText('Stale second page'), null);
  assert.ok(screen.getByText('Fresh first page'));
});

test('current membership overrides old feed metadata and access denials clear the reader', async () => {
  let denied;
  const current = props({ onCommunityAccessDenied: error => denied = error });
  const screen = render(React.createElement(PostsContainer, current));
  await act(async () => requests[0].resolve(postPage('Member card', '/page2', false)));
  assert.equal(screen.getByText('Member card').dataset.member, 'true');
  inView = true;
  screen.rerender(React.createElement(PostsContainer, current));
  const error = { status: 403 };
  await act(async () => requests.at(-1).reject(error));
  assert.equal(denied, error);
  assert.equal(screen.queryByText('Member card'), null);
  assert.equal(screen.queryByText('Share something with Garden Club…'), null);
});

test('unmounted community responses cannot invoke access callbacks', async () => {
  let called = false;
  const screen = render(React.createElement(PostsContainer, props({ onCommunityAccessDenied: () => called = true })));
  screen.unmount();
  await act(async () => requests[0].reject({ status: 403 }));
  assert.equal(called, false);
});

test('private membership revocation removes loaded cards and cannot restart an unauthorized feed', async () => {
  const screen = render(React.createElement(PostsContainer, props({ community: { ...community, is_private: true } })));
  await act(async () => requests[0].resolve(postPage('Private member post')));
  assert.ok(screen.getByText('Private member post'));
  screen.rerender(React.createElement(PostsContainer, props({ community: { ...community, is_private: true, is_member: false } })));
  assert.equal(screen.queryByText('Private member post'), null);
  assert.equal(screen.queryByText('Share something with Garden Club…'), null);
  assert.equal(requests.length, 1);
});

test('ordinary profiles retain their wall composer and account feed destination', async () => {
  const profileInfo = { id: 'profile-id', entityID: 'profile-entity', userID: 'someone', fullname: { firstName: 'Someone' } };
  const screen = render(React.createElement(PostsContainer, { profileInfo }));
  assert.equal(requests[0].query.current_user_id, 'person');
  assert.equal(requests[0].query.userID, 'ordinary-user');
  assert.equal(composerShortcuts.showScenes, true);
  assert.equal(composerShortcuts.showMoments, false);
  assert.deepEqual(composerShortcuts.profileTag, { entityId: 'profile-entity', handle: 'someone' });
  fireEvent.click(screen.getByText("Write on Someone's wall..."));
  assert.equal(composer.profileInfo.entityID, 'profile-entity');
  assert.equal(composer.community, undefined);
  await act(async () => requests[0].resolve(empty));
});

function renderDiaryProfile({
  isSharePage = false, id = 'profile-account', entityID = 'other-person',
  canView = true, userID = profileHandle, connectionStats, onRefresh = () => {},
} = {}) {
  return render(React.createElement(Profile, {
    profileInfo: profileData({ id, entityID, userID, canView, connectionStats }),
    GetProfileInfoProcess: onRefresh,
    isSharePage,
  }));
}

function profileData(overrides = {}) {
  return {
    id: 'profile-account', entityID: 'other-person', userID: profileHandle,
    type: 'user', canView: true,
    fullname: { firstName: 'Profile', middleName: 'N/A', lastName: 'Owner' },
    dateCreated: { date: '01/01/2026' },
    connection: { is_connection_present: null },
    ...overrides,
  };
}

const visitorConnectionStats = {
  connectionCount: 128,
  followerCount: 342,
  mutualConnectionCount: 4,
};

test('profile Connections shows one line per count directly below Details', () => {
  const screen = renderDiaryProfile({ connectionStats: visitorConnectionStats });
  const card = screen.getByRole('region', { name: 'Contact and follower counts' });

  assert.match(card.previousElementSibling.textContent, /Joined/);
  assert.deepEqual(
    Array.from(card.querySelectorAll('li'), row => row.textContent.trim()),
    ['Connected with 128 contacts', 'Followed by 342 profiles', 'You share 4 contacts'],
  );
});

test('profile Connections shows the owner’s totals above Diary without a mutual row', () => {
  profileHandle = auth.user.username;
  const screen = renderDiaryProfile({
    id: auth.user.userID, entityID: auth.user.entity_id,
    connectionStats: { connectionCount: 1, followerCount: 0, mutualConnectionCount: null },
  });
  const card = screen.getByRole('region', { name: 'Contact and follower counts' });

  assert.match(card.nextElementSibling.textContent, /Diary/);
  assert.deepEqual(
    Array.from(card.querySelectorAll('li'), row => row.textContent.trim()),
    ['Connected with 1 contact', 'Followed by 0 profiles'],
  );
});

test('profile Connections hides stats for signed-out shares, locked profiles, and stale profile data', () => {
  auth.auth = false;
  const shared = renderDiaryProfile({ isSharePage: true, connectionStats: visitorConnectionStats });
  assert.equal(shared.queryByRole('region', { name: 'Contact and follower counts' }), null);
  shared.unmount();

  auth.auth = true;
  const locked = renderDiaryProfile({ canView: false, connectionStats: visitorConnectionStats });
  assert.equal(locked.queryByRole('region', { name: 'Contact and follower counts' }), null);
  locked.unmount();

  const stale = renderDiaryProfile({ userID: 'previous-profile', connectionStats: visitorConnectionStats });
  assert.equal(stale.queryByRole('region', { name: 'Contact and follower counts' }), null);
});

test('profile Connections shows the updated total after a follow becomes active', async () => {
  const profileResponse = (followerCount, is_follower) => ({ data: { data: profileData({
    is_follower,
    connectionStats: { ...visitorConnectionStats, followerCount },
  }) } });
  const screen = render(React.createElement(ProfileContainer));
  await act(async () => profileRequests[0].resolve(profileResponse(342, false)));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Followed by 342 profiles/);

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Follow' })));
  assert.ok(screen.getByRole('button', { name: 'Following' }));
  assert.equal(profileRequests.length, 2);
  await act(async () => profileRequests[1].resolve(profileResponse(343, true)));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Followed by 343 profiles/);
});

test('profile Connections rechecks follower totals after sending a pending follow request', async () => {
  followIsPending = true;
  let refreshes = 0;
  const screen = renderDiaryProfile({
    connectionStats: visitorConnectionStats,
    onRefresh: () => { refreshes++; },
  });

  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Follow' })));
  assert.ok(screen.getByRole('button', { name: 'Requested' }));
  assert.equal(refreshes, 1);
});

test('profile Connections ignores a response from the previously viewed profile', async () => {
  const screen = render(React.createElement(ProfileContainer));
  const oldRequest = profileRequests[0];
  profileHandle = 'new-person';
  screen.rerender(React.createElement(ProfileContainer));
  const newRequest = profileRequests.at(-1);
  assert.equal(newRequest.userID, 'new-person');

  await act(async () => newRequest.resolve({ data: { data: profileData({
    connectionStats: visitorConnectionStats,
  }) } }));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Connected with 128 contacts/);

  await act(async () => oldRequest.resolve({ data: { data: profileData({
    userID: oldRequest.userID,
    connectionStats: { connectionCount: 99, followerCount: 123, mutualConnectionCount: 9 },
  }) } }));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Connected with 128 contacts/);
});

test('own profile Connections updates totals after an incoming relationship event', async () => {
  profileHandle = auth.user.username;
  auth.active_entity_context.id = auth.user.entity_id;
  const profileResponse = connectionCount => ({ data: { data: profileData({
    id: auth.user.userID, entityID: auth.user.entity_id,
    connectionStats: { connectionCount, followerCount: 342, mutualConnectionCount: null },
  }) } });
  const screen = render(React.createElement(ProfileContainer));
  await act(async () => profileRequests[0].resolve(profileResponse(128)));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Connected with 128 contacts/);

  document.dispatchEvent(new window.CustomEvent('profile-events-relay', { detail: {
    event: 'profile_relationship_updated', entityID: 'other-person', reason: 'contact_request_accepted',
  } }));
  await waitFor(() => assert.equal(profileRequests.length, 2));
  await act(async () => profileRequests[1].resolve(profileResponse(129)));
  assert.match(screen.getByRole('region', { name: 'Contact and follower counts' }).textContent, /Connected with 129 contacts/);
});

test('a visitor gets no diary card or request on a visible profile', () => {
  const screen = renderDiaryProfile();

  assert.ok(!screen.queryByText('Diary'));
  assert.deepEqual(diaryRequests, []);
});

test('a signed-out share page shows the profile without a diary card or request', () => {
  auth.auth = false;
  const screen = renderDiaryProfile({ isSharePage: true });

  assert.ok(screen.getByText('Shared profile'));
  assert.ok(!screen.queryByText('Diary'));
  assert.deepEqual(diaryRequests, []);
});

test('a restored web session can open the diary from its own profile', async () => {
  profileHandle = auth.user.username;
  const screen = renderDiaryProfile({ id: auth.user.userID, entityID: auth.user.entity_id });

  assert.deepEqual(diaryRequests, [[]]);
  assert.ok(await screen.findByText(/2 entries made/));
  assert.equal(screen.getByRole('link', { name: 'View' }).getAttribute('href'), '/person/diary');
});

test('a matching handle with a different account ID makes no diary request', () => {
  profileHandle = auth.user.username;
  const screen = renderDiaryProfile({ id: 'different-account' });

  assert.ok(!screen.queryByText('Diary'));
  assert.deepEqual(diaryRequests, []);
});

test('own and community profile composers open Scenes without a person tag', () => {
  const profileInfo = { id: 'person-account', entityID: 'person', userID: 'person', fullname: { firstName: 'Person' } };
  auth.active_entity_context.id = 'person';
  const screen = render(React.createElement(PostsContainer, { profileInfo }));
  assert.equal(composerShortcuts.showScenes, true);
  assert.equal(composerShortcuts.showMoments, true);
  assert.equal(composerShortcuts.profileTag, undefined);
  auth.active_entity_context.id = 'acting-page';
  screen.rerender(React.createElement(PostsContainer, { profileInfo }));
  assert.equal(composerShortcuts.showMoments, false);
  assert.equal(composerShortcuts.profileTag, undefined);
  screen.rerender(React.createElement(PostsContainer, { community }));
  assert.equal(composerShortcuts.showScenes, true);
  assert.equal(composerShortcuts.showMoments, false);
  assert.equal(composerShortcuts.communityId, community.entity_id);
  assert.equal(composerShortcuts.profileTag, undefined);
  screen.rerender(React.createElement(PostsContainer, { profileInfo, hideComposer: true }));
  assert.equal(screen.queryByText('Share your thoughts...'), null);
});

for (const kind of ['user', 'page']) {
  test(`guest ${kind} feed failures stop loading and can retry`, async () => {
    const previousAuth = auth.auth;
    auth.auth = false;
    try {
      const screen = kind === 'user'
        ? render(React.createElement(PostsContainer, { profileInfo: { id: 'profile', entityID: 'profile-entity', fullname: { firstName: 'Someone' } } }))
        : render(React.createElement(RealmProfile, { realmInfo: { entity: 'page', name: 'Page', type: 'page', members: [] }, isSharePage: true, GetProfileInfoProcess() {} }));
      assert.ok(screen.getAllByText('Loading post').length > 0);
      await act(async () => requests[0].reject({ status: 500 }));
      assert.equal(screen.queryAllByText('Loading post').length, 0);
      assert.equal(screen.queryByText('No Posts yet'), null);
      assert.ok(screen.getByText('Posts could not be loaded.'));
      fireEvent.click(screen.getByText('Try again'));
      assert.equal(requests.at(-1).query.page, 1);
      await act(async () => requests.at(-1).resolve(postPage('Recovered post')));
      assert.ok(screen.getByText('Recovered post'));
      assert.equal(screen.queryByText('Posts could not be loaded.'), null);
    } finally {
      auth.auth = previousAuth;
    }
  });
}

test('page feed retries a failed page without scrolling ahead of its pending retry', async () => {
  const screen = render(React.createElement(RealmProfile, {
    realmInfo: { entity: 'page', name: 'Page', type: 'page' },
    isSharePage: true,
    GetProfileInfoProcess() {},
  }));
  const scroller = screen.container.querySelector('.cl-profile-page__shell');
  await act(async () => requests[0].resolve(postPage('First page', '/page2')));
  fireEvent.scroll(scroller);
  assert.equal(requests.at(-1).query.page, 2);
  await act(async () => requests.at(-1).reject({ status: 500 }));
  fireEvent.scroll(scroller);
  assert.equal(requests.length, 2);
  fireEvent.click(screen.getByText('Try again'));
  assert.equal(requests.at(-1).query.page, 2);
  fireEvent.scroll(scroller);
  assert.deepEqual(requests.map(request => request.query.page), [1, 2, 2]);
  await act(async () => requests.at(-1).resolve(postPage('Second page')));
  assert.ok(screen.getByText('First page'));
  assert.ok(screen.getByText('Second page'));
});

test('personal page managers have a Manage action without the legacy admin tier', () => {
  const screen = render(React.createElement(RealmProfile, {
    realmInfo: { id:'page',realm_id:'page',entity:'page-entity',name:'Page',type:'page',is_admin:false,
      capabilities:{can_manage:true,can_manage_roles:true} },
    isSharePage:false, GetProfileInfoProcess() {},
  }));
  assert.ok(screen.getByRole('button', { name:'Manage' }));
});

test('community avatar skips Moments and Thoughts while ordinary avatars retain them', () => {
  momentCalls = thoughtCalls = 0;
  const base = { userID: 'garden', entityId: 'garden-entity', realm_id: 'garden', type: 'realm', profile: 'photo.jpg', isAllowed: true, getpostprocess() {} };
  const screen = render(React.createElement(ProfilePicContainer, { ...base, realm_type: 'community' }));
  assert.equal(momentCalls, 0);
  assert.equal(thoughtCalls, 0);
  assert.ok(screen.getByText('Upload New Photo'));
  assert.ok(screen.getByText('View Photo'));
  screen.rerender(React.createElement(ProfilePicContainer, { ...base, realm_type: 'page' }));
  assert.equal(momentCalls, 1);
  assert.equal(thoughtCalls, 1);
});
