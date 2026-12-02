import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const created = [];
let server;
let closePool;
let uniqueUser, cleanupUsers;
let base;

before(async () => {
  ({ closePool } = await import('../../src/db/pool.js'));
  ({ uniqueUser, cleanupUsers } = await import('./helpers.js'));
  const { createApp } = await import('../../src/app.js');
  server = createApp({ rateLimit: false }).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await cleanupUsers(created);
  await closePool();
});

async function call(method, path, { cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { res, json: text ? JSON.parse(text) : null };
}

async function account(username) {
  const user = uniqueUser();
  if (username) user.username = username;
  created.push(user.username);
  const { res, json } = await call('POST', '/api/auth/register', { body: user });
  assert.equal(res.status, 201);
  return { id: json.id, username: user.username, cookie: res.headers.getSetCookie()[0].split(';')[0] };
}

const search = (who, q) => call('GET', `/api/friends/search?q=${encodeURIComponent(q)}`, { cookie: who.cookie });

describe('amis : recherche', () => {
  it('trouve par morceau de pseudo, sans la casse, avec la relation, sans soi-même', async () => {
    // Usernames are 20 characters at most
    const tag = `s${randomBytes(3).toString('hex')}`;
    const me = await account(`${tag}me`);
    const friend = await account(`${tag}ami`);
    const asked = await account(`${tag}demande`);
    const asker = await account(`${tag}demandeur`);
    const stranger = await account(`${tag}inconnu`);

    await call('POST', '/api/friends/requests', { cookie: me.cookie, body: { userId: friend.id } });
    await call('POST', `/api/friends/requests/${me.id}/accept`, { cookie: friend.cookie });
    await call('POST', '/api/friends/requests', { cookie: me.cookie, body: { userId: asked.id } });
    await call('POST', '/api/friends/requests', { cookie: asker.cookie, body: { userId: me.id } });

    const { res, json } = await search(me, tag.toUpperCase());
    assert.equal(res.status, 200);
    const relations = Object.fromEntries(json.items.map((item) => [item.user.username, item.relation]));
    assert.deepEqual(relations, {
      [friend.username]: 'friends',
      [asked.username]: 'request-sent',
      [asker.username]: 'request-received',
      [stranger.username]: 'none',
    });
  });

  it("met la correspondance exacte en premier et traite % et _ comme du texte", async () => {
    const tag = `x${randomBytes(3).toString('hex')}`;
    const me = await account();
    const exact = await account(tag);
    await account(`${tag}zz`);
    assert.equal((await search(me, tag)).json.items[0].user.id, exact.id);
    assert.deepEqual((await search(me, '%')).json.items, []);
    assert.deepEqual((await search(me, `${tag.slice(0, 2)}_`)).json.items, []);
  });

  it('exige une connexion et un texte', async () => {
    const me = await account();
    assert.equal((await call('GET', '/api/friends/search?q=a')).res.status, 401);
    assert.equal((await search(me, '   ')).res.status, 400);
    assert.equal((await search(me, 'x'.repeat(33))).res.status, 400);
  });
});
