// Run with node --test tools/shared-store.test.js. No network or Drive access.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const read = file => fs.readFileSync(file, 'utf8');
const noop = () => {};
function client(fetch, storage = new Map()) {
  const ctx = vm.createContext({
    fetch, gdWeb: true, navigator: {}, crypto: require('node:crypto').webcrypto,
    songs: {}, opt: {}, blocks: [], songNotes: '', bdata: noop, esc: String, $: () => null,
    ask: (_, __, ___, cb) => cb('Test playlist'), noop,
    favs: { liked: [], lists: [] }, clean: x => x, save: noop, toast: noop,
    renderSongs: noop, renderBin: noop, renderLists: noop, renderSel: noop,
    setTimeout: noop, clearTimeout: noop, addEventListener: noop, gdBtn: { addEventListener: noop },
    localStorage: {
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k)
    }
  });
  const run = src => vm.runInContext(src, ctx);
  run(read('js/songs.js'));
  run(read('js/favourites-trying.js'));
  run('renderSongs = renderLists = renderBin = noop');
  run(read('js/shared-store.js'));
  run('loadBallot()');
  return run;
}

test('one offline like never deletes a remote song or removes a remote like', async () => {
  const db = store();
  const run = client(db.fetch);
  await run("selectMember('Nic')");
  db.post('Matt', [{ t: 'song', id: 'new', v: { name: 'New' } }, vote('Matt', 1, 'remote')]);
  await run("SH.pend = true; setVote('a', 1); shSync()");
  assert.equal(db.get('Nic').songs.new.name, 'New');
  assert.equal(db.get('Nic').totals.a.likes, 2);
  assert.equal(run('songs.new.name'), 'New');
});

test('offline restart and listener switch preserve queued author, remote song and both votes', async () => {
  const db = store(), storage = new Map();
  let run = client(async () => { throw Error('offline'); }, storage);
  await run("selectMember('Jack')");
  await run("setVote('a', 1); shSync()");
  run = client(db.fetch, storage);
  assert.equal(run('me'), 'Jack');
  assert.equal(run('myVotes.a'), 1);
  db.post('Matt', [vote('Matt', 1, 'other'), { t: 'song', id: 's', v: { name: 'Other' } }]);
  await run("me = 'Dane'; showVotes(); shStart()");
  assert.equal(run('myVotes.a'), undefined);
  assert.equal(run('songs.s.name'), 'Other');
  assert.equal(run('ballot.queue.length'), 0);
  assert.deepEqual(db.get('Jack').totals.a, { likes: 2, dislikes: 0, pending: 2 });
  assert.deepEqual(db.get('Dane').votes, {});
});
test('lost acknowledgement and stale second device cannot undo newer choices', async () => {
  const db = store(), storage = new Map();
  let lost = true;
  let a = client(async (url, init) => {
    const result = await db.fetch(url, init);
    if (init.body && lost) {
      lost = false;
      await result.json();
      throw Error('lost ack');
    }
    return result;
  }, storage);
  await a("selectMember('Nic')");
  await a("setVote('a', 1); shSync()");
  assert.equal(a('ballot.queue.length'), 1);
  const b = client(db.fetch);
  await b("selectMember('Nic')");
  await b("setVote('a', -1); shSync()");
  a = client(db.fetch, storage);
  await a('shStart()');
  assert.equal(a('ballot.queue.length'), 0);
  assert.equal(a('myVotes.a'), -1);
  await b("setVote('a', 0); shSync()");
  await a("setVote('a', 1); shSync()");
  assert.deepEqual(db.get('Nic').votes, {});
  assert.equal(a('myVotes.a'), undefined);
});
test('edit during POST stays queued until its own acknowledgement', async () => {
  const db = store();
  let inject = true;
  const run = client(async (url, init) => {
    if (init.body && inject) {
      inject = false;
      run("setVote('a', -1); songs.s.name = 'Later'");
    }
    return db.fetch(url, init);
  });
  await run("selectMember('Dane')");
  await run("setVote('a', 1); songs.s = clean({name:'First'}); shSync()");
  assert.equal(run('myVotes.a'), -1);
  assert.equal(run('voteTotals.a'), undefined);
  assert.equal(run('ballot.queue.length'), 1);
  assert.equal(run('songs.s.name'), 'Later');
  await run('shSync()');
  assert.equal(db.get('Dane').votes.a, -1);
  assert.equal(db.get('Dane').songs.s.name, 'Later');
});
test('refusals and legacy replies retain local edits and votes', async () => {
  const db = store(['a']);
  let reply;
  const run = client((...args) => reply ? { ok: true, json: () => reply } : db.fetch(...args));
  await run("selectMember('Nic')");
  reply = { songs: {}, lists: {}, likes: [] };
  await run('shSync()');
  assert.equal(run('myVotes.a'), 1);
  await run("setVote('a', -1); shSync()");
  assert.equal(run('myVotes.a'), -1);
  assert.equal(run('ballot.queue.length'), 1);
  reply.refused = ['s'];
  await run("songs.s = clean({name:'Local'}); shSync()");
  assert.equal(run('songs.s.name'), 'Local');
  assert.equal(run('SH.pend'), true);
  assert.equal(run('ballot.queue.length'), 1);
});
test('offline song collision keeps both versions, explicit owner and song metadata', async () => {
  const db = store();
  db.post('Jack', [{ t: 'song', id: 's', v: { name: 'A', fd: 'Matt', st: 0, ex: 'hash', seed: 'day' } }]);
  const run = client(db.fetch);
  await run("selectMember('Matt')");
  assert.equal(run("payload('B').by"), 'Matt');
  db.post('Dane', [{ t: 'song', id: 's', v: { name: 'Remote' } }]);
  await run("songs.s.name = 'Local'; SH.pend = true; shSync()");
  const songs = Object.values(db.get('Matt').songs);
  assert.deepEqual(songs.map(x => x.name).sort(), ['Local (offline copy)', 'Remote']);
  for (const s of songs) assert.deepEqual([s.by, s.st, s.ex, s.seed], ['Jack', 0, 'hash', 'day']);
});

test('two concurrent Likes and a Dislike, repeated across client and server restarts', async () => {
  const db = store(), deviceA = new Map(), deviceB = new Map();
  let a = client(db.fetch, deviceA), b = client(db.fetch, deviceB);
  await Promise.all([a("selectMember('Nic')"), b("selectMember('Jack')")]);
  for (const k of ['first', 'second']) {
    const key = JSON.stringify(k);
    await Promise.all([a(`toggleLike(${key}); shSync()`), b(`toggleLike(${key}); shSync()`)]);
    assert.deepEqual(db.get('Jack').totals[k], { likes: 2, dislikes: 0, pending: 2 });
    await a(`setVote(${key}, -1); shSync()`);
    db.restart();
    a = client(db.fetch, deviceA);
    b = client(db.fetch, deviceB);
    await Promise.all([a('shStart()'), b('shStart()')]);
    assert.deepEqual(db.get('Nic').totals[k], { likes: 1, dislikes: 1, pending: 2 });
    assert.equal(a(`voteMarks(${key})`), b(`voteMarks(${key})`));
    assert.match(a(`voteMarks(${key})`), /<i>♥<\/i><i>▼<\/i><i>○<\/i><i>○<\/i>/);
    assert.doesNotMatch(JSON.stringify(db.get('Dane')), /first|second|Nic|Jack/);
  }
});

test('no results before voting, during pending changes, after clear or listener switch', async () => {
  const db = store(['a']), run = client(db.fetch);
  const hidden = () => assert.doesNotMatch(run("heart('a')"), /votes|pending|dislikes|<i>/);
  await run("selectMember('Jack')");
  hidden();
  run("setVote('a', -1)");
  hidden();
  await run('shSync()');
  assert.match(run("heart('a')"), /1 like, 1 dislike, 2 pending/);
  run("toggleLike('a')");
  hidden();
  await run('shSync()');
  assert.equal(db.get('Jack').votes.a, 1);
  assert.match(run("heart('a')"), /2 likes, 0 dislikes, 2 pending/);
  const switchRequest = run("selectMember('Matt')");
  hidden();
  await switchRequest;
  hidden();
  await run("selectMember('Jack')");
  run("toggleLike('a')");
  hidden();
  await run('shSync()');
  hidden();
  assert.deepEqual(db.get('Jack').totals, {});
});

test('playlist creation, add, remove and heart clear are independent', async () => {
  const db = store(), run = client(db.fetch);
  await run("selectMember('Matt')");
  await run("newList('a'); toggleIn(favs.lists[0], 'b'); shSync()");
  assert.deepEqual(db.get('Matt').votes, {});
  await run("toggleLike('a'); toggleIn(favs.lists[0], 'a'); shSync()");
  assert.deepEqual(db.get('Matt').votes, { a: 1 });
  await run("toggleIn(favs.lists[0], 'a'); toggleLike('a'); shSync()");
  assert.deepEqual(db.get('Matt').votes, {});
  assert.deepEqual(Object.values(db.get('Matt').lists)[0].keys, ['b', 'a']);
});

test('replay after a lost acknowledgement keeps a single vote and does not advance revision', async () => {
  const db = store(), op = vote('Dane', 1, 'a1');
  const first = db.post('Dane', [op]);
  db.restart();
  assert.deepEqual(db.post('Dane', [op]), first);
  assert.deepEqual(first.totals.a, { likes: 1, dislikes: 0, pending: 3 });
});

test('index and service worker include all application scripts and styles', () => {
  const html = read('index.html');
  const cache = JSON.parse(read('sw.js').match(/const PRECACHE=(\[.*\]);/)[1]);
  for (const dir of ['js', 'css']) {
    for (const file of fs.readdirSync(dir).filter(f => /\.(js|css)$/.test(f))) {
      const path = dir + '/' + file;
      assert.ok(html.includes(path), path);
      assert.ok(cache.includes('./' + path), path);
    }
  }
});

function store(likes = []) {
  const files = new Map([
    ['Riff Arranger shared.json', JSON.stringify({ rev: 1, songs: {}, lists: {}, likes })],
    ['Riff Arranger history.json', '[]']
  ]);
  let locked = false, gs;
  function restart() {
    gs = vm.createContext({
      JSON, LockService: { getScriptLock: () => ({
        waitLock() { assert.equal(locked, false); locked = true; },
        releaseLock() { locked = false; }
      }) },
      DriveApp: { getFilesByName: name => ({
        hasNext: () => files.has(name),
        next: () => ({
          getBlob: () => ({ getDataAsString: () => files.get(name) }),
          setContent(txt) { assert.ok(locked); files.set(name, txt); }
        })
      }) }
    });
    vm.runInContext(read('tools/shared-store.gs') + '\nbackup_ = () => {}; out_ = x => JSON.parse(JSON.stringify(x))', gs);
  }
  restart();
  const post = (who, ops) => gs.doPost({ postData: { contents: JSON.stringify({ who, ops }) } });
  const get = who => gs.doGet({ parameter: { who } });
  const fetch = async (url, init) => ({
    ok: true,
    json: async () => {
      if (!init.body) return get(new URL(url).searchParams.get('who') || '');
      const { who, ops } = JSON.parse(init.body);
      return post(who, ops);
    }
  });
  return { post, get, restart, fetch, files };
}
const vote = (who, v, id, prev = null) => ({ t: 'vote', k: 'a', who, v, id, prev });
test('migration runs once, old clients stay independent and projections omit named ballots', () => {
  const db = store(['a']);
  assert.equal(db.get('Nic').votes.a, 1);
  assert.deepEqual(db.get('Matt').totals, {});
  assert.deepEqual(db.post('Nic', [vote('Nic', 0, 'clear')]).ack, ['clear']);
  for (let i = 0; i < 2; i++) {
    db.restart();
    assert.deepEqual(db.get('Nic').votes, {});
    assert.deepEqual(db.get('Nic').totals, {});
    assert.deepEqual(db.get('').likes, ['a']);
  }
  assert.deepEqual(db.post('', [{ t: 'like', k: 'b', on: true }]).likes, ['a', 'b']);
  assert.deepEqual(db.get('Nic').votes, {});
  assert.ok(!('votes' in db.get('')));
  assert.doesNotMatch(JSON.stringify(db.get('Matt')), /Nic|Matt|Jack|Dane|clear/);
});
test('invalid member, value, token or corrupt store fails closed', () => {
  const db = store();
  for (const op of [vote('Other', 1, 'id'), vote('Nic', '1', 'id'), vote('Nic', 2, 'id'),
    vote('Matt', 1, 'id'), vote('Nic', 1, ''), { ...vote('Nic', 1, 'id'), k: '__proto__' }])
    assert.ok(db.post('Nic', [op]).error);
  assert.ok(db.get('Other').error);
  const file = 'Riff Arranger shared.json';
  for (const bad of ['{', '{}', '{"rev":0,"songs":{},"lists":{},"likes":[],"schema":2}']) {
    db.files.set(file, bad);
    assert.ok(db.post('Nic', [vote('Nic', 1, 'id')]).error);
    assert.equal(db.files.get(file), bad);
  }
});
