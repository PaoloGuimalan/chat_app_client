const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');

test('Scenes open Studio with the complete web return path and the selected community or profile tag', () => {
  const api = {};
  const assigned = [];
  const location = { pathname: '/communities/garden', search: '?sort=new', hash: '#posts', assign: url => assigned.push(url) };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/reusables/hooks/studio.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: api, URLSearchParams, window: { location } });

  const profileTag = { entityId: 'person+/42', handle: 'alicia.n' };
  api.openStudioScene({ communityId: 'community+/42', profileTag });
  api.openStudioScene();
  location.pathname = '/alicia.n';
  api.openStudioScene({ profileTag });
  api.openStudioMoment();
  const [community, timeline, profile, moment] = assigned.map(url => new URL(url, 'https://chatterloop.test'));
  assert.equal(community.pathname, '/studio/');
  assert.equal(community.searchParams.get('compose'), 'scene');
  assert.equal(community.searchParams.get('from'), 'webapp');
  assert.equal(community.searchParams.get('returnTo'), '/communities/garden?sort=new#posts');
  assert.equal(community.searchParams.get('community'), 'community+/42');
  assert.equal(community.searchParams.has('tagEntityId'), false);
  assert.equal(community.searchParams.has('tagHandle'), false);
  assert.equal(timeline.searchParams.has('community'), false);
  assert.equal(timeline.searchParams.has('tagEntityId'), false);
  assert.equal(profile.searchParams.get('returnTo'), '/alicia.n?sort=new#posts');
  assert.equal(profile.searchParams.get('tagEntityId'), 'person+/42');
  assert.equal(profile.searchParams.get('tagHandle'), 'alicia.n');
  assert.equal(moment.searchParams.has('tagEntityId'), false);
  assert.equal(moment.searchParams.has('tagHandle'), false);
});

test('Studio completion uses a one-time Home alert for the current acting entity',()=>{
  const values=new Map(),sessionStorage={getItem:key=>values.get(key)??null,removeItem:key=>values.delete(key)};
  const api={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/reusables/hooks/studio.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:api,window:{sessionStorage},Date,JSON});
  assert.equal(typeof api.consumeStudioMomentNotice,'function');
  const put=patch=>values.set('chatterloop:studio:moment-shared',JSON.stringify({version:1,entityId:'realm',destination:'webapp',createdAt:1000,...patch}));
  put();assert.equal(api.consumeStudioMomentNotice('realm',1100),'Your Moment is live for 24 hours.');assert.equal(api.consumeStudioMomentNotice('realm',1100),null);
  for(const patch of [{entityId:'person'},{destination:'studio'},{createdAt:-300000},{createdAt:1200},{version:2}]){put(patch);assert.equal(api.consumeStudioMomentNotice('realm',1100),null);}
  values.set('chatterloop:studio:moment-shared','broken JSON');assert.equal(api.consumeStudioMomentNotice('realm',1100),null);
});

test('Scene receipts show publication or approval once for the matching web actor', () => {
  const values = new Map();
  const sessionStorage = { getItem: key => values.get(key) ?? null, removeItem: key => values.delete(key) };
  const api = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/reusables/hooks/studio.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports: api, window: { sessionStorage } });

  const put = (patch = {}) => values.set('chatterloop:studio:scene-shared', JSON.stringify({
    version: 1, entityId: 'realm', destination: 'webapp', createdAt: 1000, ...patch,
  }));
  put();
  assert.equal(api.consumeStudioSceneNotice('realm', 1100), 'Your Scene is live.');
  assert.equal(api.consumeStudioSceneNotice('realm', 1100), null);
  put({ pending: true });
  assert.equal(api.consumeStudioSceneNotice('realm', 1100), 'Your Scene was submitted for approval.');
  for (const patch of [{ entityId: 'person' }, { destination: 'studio' }, { createdAt: -300000 }, { createdAt: 1200 }, { version: 2 }]) {
    put(patch);
    assert.equal(api.consumeStudioSceneNotice('realm', 1100), null);
  }
});
