import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';

const created = [];
const clients = [];
let server;
let app;
let gameSocket;
let closePool;
let query;
let uniqueUser, cleanupUsers;
let duelsService;
let base;
let wsBase;

before(async () => {
  ({ closePool, query } = await import('../../src/db/pool.js'));
  ({ uniqueUser, cleanupUsers } = await import('./helpers.js'));
  duelsService = await import('../../src/services/duels.service.js');
  const { createApp } = await import('../../src/app.js');
  const { attachGameSocket } = await import('../../src/realtime/gameSocket.js');
  app = createApp({ rateLimit: false });
  server = app.listen(0);
  gameSocket = attachGameSocket(server, app.locals.gameHub);
  base = `http://127.0.0.1:${server.address().port}`;
  wsBase = `ws://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const client of clients) client.terminate();
  gameSocket.close();
  app.locals.duelNotifier.close();
  app.locals.gameHub.close();
  server.closeAllConnections();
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

async function account(points = 100) {
  const user = uniqueUser();
  created.push(user.username);
  const { res, json } = await call('POST', '/api/auth/register', { body: user });
  assert.equal(res.status, 201);
  const who = { id: json.id, username: user.username, cookie: res.headers.getSetCookie()[0].split(';')[0] };
  if (points > 0) await give(who, points);
  return who;
}

// Points from a revealed ticket, without playing it
const give = (who, points) =>
  query(
    `INSERT INTO ticket_plays (user_id, ticket, points, sequence, revealed_at)
     VALUES ($1, 'royale', $2, 'A', now())`,
    [who.id, points],
  );

async function befriend(a, b) {
  await call('POST', '/api/friends/requests', { cookie: a.cookie, body: { userId: b.id } });
  const { res } = await call('POST', `/api/friends/requests/${a.id}/accept`, { cookie: b.cookie });
  assert.equal(res.status, 200);
}

async function friends(pointsA = 100, pointsB = 100) {
  const a = await account(pointsA);
  const b = await account(pointsB);
  await befriend(a, b);
  return { a, b };
}

const invite = (who, opponent, ticket = 'etoile-filante') =>
  call('POST', '/api/game/duels', { cookie: who.cookie, body: { opponentId: opponent.id, ticket } });
const accept = (who, id) => call('POST', `/api/game/duels/${id}/accept`, { cookie: who.cookie });
const cancel = (who, id) => call('POST', `/api/game/duels/${id}/cancel`, { cookie: who.cookie });
const reveal = (who, id, keys) =>
  call('POST', `/api/game/duels/${id}/reveal`, { cookie: who.cookie, body: { keys } });
const current = async (who) => (await call('GET', '/api/game/duels/current', { cookie: who.cookie })).json;
const score = async (who) => (await call('GET', '/api/game/leaderboard', { cookie: who.cookie })).json.me.score;

// Skips the countdown and the minimal scratching time
const startNow = (id) =>
  query(`UPDATE duels SET started_at = now() - interval '5 seconds' WHERE id = $1`, [id]);

async function started(a, b, ticket) {
  const { json: duel } = await invite(a, b, ticket);
  assert.equal((await accept(b, duel.id)).res.status, 200);
  await startNow(duel.id);
  const { duel: live } = await current(a);
  return live;
}

describe('duels : invitation', () => {
  it("invite un ami, avec la mise du ticket, sans montrer de séquence", async () => {
    const { a, b } = await friends();
    const { res, json } = await invite(a, b, 'diamant-rouge');
    assert.equal(res.status, 201);
    assert.equal(json.status, 'pending');
    assert.equal(json.stake, 25);
    assert.equal(json.challenger.id, a.id);
    assert.equal(json.opponent.id, b.id);
    assert.equal(json.sequence, null);

    assert.equal((await current(a)).duel.id, json.id);
    const forB = await current(b);
    assert.equal(forB.duel, null);
    assert.deepEqual(forB.invites.map((d) => d.id), [json.id]);
  });

  it("refuse de défier quelqu'un qui n'est pas un ami, ou soi-même", async () => {
    const a = await account();
    const b = await account();
    assert.equal((await invite(a, b)).res.status, 403);
    assert.equal((await invite(a, a)).res.status, 400);
  });

  it('refuse une mise plus grande que le solde, sans dévoiler celui de l’adversaire', async () => {
    const { a, b } = await friends(30, 100);
    const mine = await invite(a, b, 'royale');
    assert.equal(mine.res.status, 400);
    assert.deepEqual(mine.json.error.details, { score: 30, stake: 50 });

    const { a: rich, b: poor } = await friends(100, 5);
    const theirs = await invite(rich, poor, 'etoile-filante');
    assert.equal(theirs.res.status, 400);
    assert.deepEqual(theirs.json.error.details, { stake: 10 });
  });

  it('un seul duel ouvert à la fois ; annuler libère la place', async () => {
    const { a, b } = await friends();
    const c = await account();
    await befriend(a, c);
    const { json: first } = await invite(a, b);
    assert.equal((await invite(a, c)).res.status, 409);

    const { res, json } = await cancel(a, first.id);
    assert.equal(res.status, 200);
    assert.equal(json.status, 'cancelled');
    assert.equal((await invite(a, c)).res.status, 201);
    assert.equal((await accept(b, first.id)).res.status, 409);
  });

  it("l'adversaire peut refuser", async () => {
    const { a, b } = await friends();
    const { json } = await invite(a, b);
    assert.equal((await cancel(b, json.id)).json.status, 'declined');
    assert.equal((await current(a)).duel, null);
    assert.equal((await cancel(b, json.id)).res.status, 409);
  });

  it("seul l'adversaire accepte ; un inconnu ne voit pas le duel", async () => {
    const { a, b } = await friends();
    const stranger = await account();
    const { json } = await invite(a, b);
    assert.equal((await accept(a, json.id)).res.status, 404);
    assert.equal((await accept(stranger, json.id)).res.status, 404);
    assert.equal((await cancel(stranger, json.id)).res.status, 404);
  });

  it("accepter vérifie encore le solde (les points ont pu baisser entre-temps)", async () => {
    const { a, b } = await friends(100, 100);
    const { json } = await invite(a, b, 'royale');
    await query(`DELETE FROM ticket_plays WHERE user_id = $1`, [b.id]);
    await give(b, 20);
    const { res, json: error } = await accept(b, json.id);
    assert.equal(res.status, 400);
    assert.deepEqual(error.error.details, { score: 20, stake: 50 });
    // Refused: the invite stays pending, and B is not seated
    assert.equal((await current(a)).duel.status, 'pending');
    assert.equal((await current(b)).duel, null);
  });
});

describe('duels : partie', () => {
  it('la séquence reste cachée pendant le compte à rebours', async () => {
    const { a, b } = await friends();
    const { json } = await invite(a, b);
    const { res, json: accepted } = await accept(b, json.id);
    assert.equal(res.status, 200);
    assert.equal(accepted.status, 'active');
    assert.equal(accepted.sequence, null);
    assert.ok(new Date(accepted.startsAt) > new Date(accepted.serverNow));
    assert.equal((await current(a)).duel.sequence, null);
    assert.equal((await reveal(a, json.id, 'AAAA')).res.status, 400);
  });

  it('le premier qui ouvre gagne la mise de l’autre', async () => {
    const { a, b } = await friends(100, 100);
    const duel = await started(a, b, 'etoile-filante');
    assert.match(duel.sequence, /^[ASDFJKL]{4}$/);
    assert.equal((await current(b)).duel.sequence, duel.sequence);

    const { res, json } = await reveal(b, duel.id, duel.sequence.toLowerCase());
    assert.equal(res.status, 200);
    assert.equal(json.duel.status, 'finished');
    assert.equal(json.duel.winnerId, b.id);
    assert.ok(json.duel.durationMs >= 0);
    assert.equal(json.leaderboard.me.score, 110);
    assert.equal(await score(a), 90);

    const late = await reveal(a, duel.id, duel.sequence);
    assert.equal(late.res.status, 409);
    assert.equal(late.json.error.details.winnerId, b.id);
    assert.equal((await current(a)).duel, null);
  });

  it('deux ouvertures simultanées : un seul gagnant, payé une fois', async () => {
    const { a, b } = await friends(100, 100);
    const duel = await started(a, b, 'etoile-filante');
    const results = await Promise.all([reveal(a, duel.id, duel.sequence), reveal(b, duel.id, duel.sequence)]);
    assert.deepEqual(results.map((r) => r.res.status).sort(), [200, 409]);
    assert.equal((await score(a)) + (await score(b)), 200);
    const { rows } = await query('SELECT delta FROM duel_results WHERE duel_id = $1', [duel.id]);
    assert.deepEqual(rows.map((r) => r.delta).sort((x, y) => x - y), [-10, 10]);
  });

  it('refuse une mauvaise séquence, un grattage trop rapide et un inconnu', async () => {
    const { a, b } = await friends();
    const stranger = await account();
    const duel = await started(a, b, 'etoile-filante');
    const wrong = duel.sequence[0] === 'A' ? 'SSSS' : 'AAAA';
    assert.equal((await reveal(a, duel.id, wrong)).res.status, 400);
    assert.equal((await reveal(stranger, duel.id, duel.sequence)).res.status, 404);

    await query(`UPDATE duels SET started_at = now() WHERE id = $1`, [duel.id]);
    const fast = await reveal(a, duel.id, duel.sequence);
    assert.equal(fast.res.status, 400);
    assert.equal(fast.json.error.message, 'Grattage trop rapide');
  });

  it('un joueur déjà en duel ne peut ni être invité ni accepter un autre duel', async () => {
    const { a, b } = await friends();
    const c = await account();
    const d = await account();
    await befriend(c, a);
    await befriend(d, b);
    const { json: pending } = await invite(c, a);
    await started(a, b, 'etoile-filante');
    const busy = await invite(d, b);
    assert.equal(busy.res.status, 409);
    assert.equal(busy.json.error.message, 'Votre adversaire est déjà en duel');
    assert.equal((await accept(a, pending.id)).res.status, 409);
  });

  it("l'abandon donne la victoire à l'autre joueur", async () => {
    const { a, b } = await friends(100, 100);
    const duel = await started(a, b, 'diamant-rouge');
    const forfeited = await duelsService.forfeitDuel(duel.id, a.id);
    assert.equal(forfeited.status, 'forfeit');
    assert.equal(forfeited.winnerId, b.id);
    assert.equal(await score(a), 75);
    assert.equal(await score(b), 125);
    assert.equal(await duelsService.forfeitDuel(duel.id, a.id), null);
  });
});

describe('duels : expiration', () => {
  it("une invitation sans réponse expire, sans bouger de points", async () => {
    const { a, b } = await friends();
    const { json } = await invite(a, b);
    await query(`UPDATE duels SET created_at = now() - interval '2 minutes' WHERE id = $1`, [json.id]);
    assert.equal((await accept(b, json.id)).res.status, 404);
    const expired = await duelsService.expireStale();
    assert.ok(expired.some((d) => d.id === json.id && d.status === 'expired' && d.challengerId === a.id));
    assert.equal((await current(a)).duel, null);
  });

  it("un duel que personne ne gagne à temps expire, sans bouger de points", async () => {
    const { a, b } = await friends(100, 100);
    const duel = await started(a, b, 'etoile-filante');
    await query(`UPDATE duels SET started_at = now() - interval '2 minutes' WHERE id = $1`, [duel.id]);
    assert.equal((await reveal(a, duel.id, duel.sequence)).res.status, 404);
    await duelsService.expireStale();
    assert.equal((await current(a)).duel, null);
    assert.equal((await current(b)).duel, null);
    assert.equal(await score(a), 100);
    assert.equal(await score(b), 100);
  });
});

describe('duels : socket du jeu', () => {
  function open(who, origin) {
    const headers = {};
    if (who) headers.cookie = who.cookie;
    if (origin) headers.origin = origin;
    const ws = new WebSocket(`${wsBase}/ws/game`, { headers });
    clients.push(ws);
    ws.on('error', () => {});
    const events = [];
    ws.on('message', (raw) => events.push(JSON.parse(raw.toString())));
    ws.next = async (type) => {
      for (;;) {
        const found = events.find((e) => e.type === type);
        if (found) {
          events.splice(events.indexOf(found), 1);
          return found;
        }
        await once(ws, 'message');
      }
    };
    return ws;
  }

  it('refuse une connexion sans session, ou depuis un autre site', async () => {
    const anonymous = open(null);
    const [, res] = await once(anonymous, 'unexpected-response');
    assert.equal(res.statusCode, 401);

    const a = await account();
    const forged = open(a, 'https://evil.example');
    const [, forgedRes] = await once(forged, 'unexpected-response');
    assert.equal(forgedRes.statusCode, 401);
  });

  it('pousse invitation, départ, progression et résultat aux deux joueurs', async () => {
    const { a, b } = await friends(100, 100);
    const wsA = open(a);
    const wsB = open(b);
    await Promise.all([once(wsA, 'open'), once(wsB, 'open')]);

    const { json: duel } = await invite(a, b);
    assert.equal((await wsB.next('duel:invite')).duel.id, duel.id);

    await accept(b, duel.id);
    assert.equal((await wsA.next('duel:accepted')).duel.sequence, null);
    // The sequence comes at the end of the countdown (3 s)
    const start = await wsA.next('duel:start');
    assert.equal((await wsB.next('duel:start')).sequence, start.sequence);

    wsA.send(JSON.stringify({ type: 'progress', count: 2 }));
    const progress = await wsB.next('duel:progress');
    assert.deepEqual(progress, { type: 'duel:progress', duelId: duel.id, userId: a.id, count: 2 });

    // The real countdown is over, the minimal scratching time is skipped
    await startNow(duel.id);
    assert.equal((await reveal(a, duel.id, start.sequence)).res.status, 200);
    const result = await wsB.next('duel:finished');
    assert.equal(result.duel.winnerId, a.id);
  });
});

describe('duels : rush', () => {
  const inviteRush = (who, opponent, stake) =>
    call('POST', '/api/game/duels', { cookie: who.cookie, body: { mode: 'rush', opponentId: opponent.id, stake } });
  const buy = (who, id, ticket) =>
    call('POST', `/api/game/duels/${id}/tickets`, { cookie: who.cookie, body: { ticket } });
  const open = (who, id, play, keys = play.sequence) =>
    call('POST', `/api/game/duels/${id}/tickets/${play.id}/reveal`, { cookie: who.cookie, body: { keys } });
  // Skips the minimal scratching time of a ticket
  const scratched = (playId) =>
    query(`UPDATE duel_tickets SET created_at = now() - interval '1 minute' WHERE id = $1`, [playId]);
  // Moves the rush past its end and its grace
  const over = (id) => query(`UPDATE duels SET started_at = now() - interval '40 seconds' WHERE id = $1`, [id]);

  async function rushing(a, b, stake = 100) {
    const { res, json } = await inviteRush(a, b, stake);
    assert.equal(res.status, 201);
    assert.equal((await accept(b, json.id)).res.status, 200);
    await startNow(json.id);
    return json;
  }

  async function play(who, id, ticket) {
    const { res, json } = await buy(who, id, ticket);
    assert.equal(res.status, 201);
    assert.match(json.sequence, /^[ASDFJKL]+$/);
    await scratched(json.id);
    return open(who, id, json);
  }

  it('invite avec la mise choisie, sans ticket ; les deux doivent pouvoir la couvrir', async () => {
    const { a, b } = await friends(300, 300);
    assert.equal((await inviteRush(a, b, 5)).res.status, 400);
    assert.equal((await inviteRush(a, b, 400)).res.status, 400);
    const { res, json } = await inviteRush(a, b, 200);
    assert.equal(res.status, 201);
    assert.equal(json.mode, 'rush');
    assert.equal(json.ticket, null);
    assert.equal(json.stake, 200);
    // B's points drop below the stake before the accept: refused
    await query(`DELETE FROM ticket_plays WHERE user_id = $1`, [b.id]);
    await give(b, 100);
    assert.equal((await accept(b, json.id)).res.status, 400);
  });

  it('le plus gros total en 30 s prend la mise ; les tickets du rush ne vont pas au classement', async () => {
    const { a, b } = await friends(300, 300);
    const duel = await rushing(a, b, 200);

    const first = await play(a, duel.id, 'royale');
    assert.equal(first.res.status, 200);
    assert.equal(first.json.points, 50);
    assert.deepEqual(first.json.scores, { challenger: 50, opponent: 0 });
    assert.deepEqual((await play(a, duel.id, 'etoile-filante')).json.scores, { challenger: 60, opponent: 0 });
    assert.deepEqual((await play(b, duel.id, 'diamant-rouge')).json.scores, { challenger: 60, opponent: 25 });
    assert.equal((await current(b)).duel.scores.opponent, 25);
    // Nothing paid during the rush
    assert.equal(await score(a), 300);

    assert.equal(await duelsService.finishRush(duel.id), null, 'pas avant la fin');
    await over(duel.id);
    const result = await duelsService.finishRush(duel.id);
    assert.equal(result.status, 'finished');
    assert.equal(result.winnerId, a.id);
    assert.deepEqual(result.scores, { challenger: 60, opponent: 25 });
    assert.equal(await score(a), 500);
    assert.equal(await score(b), 100);
    assert.equal(await duelsService.finishRush(duel.id), null, 'payé une seule fois');
    assert.equal((await current(a)).duel, null);
  });

  it('égalité : personne ne paie', async () => {
    const { a, b } = await friends(100, 100);
    const duel = await rushing(a, b, 50);
    await over(duel.id);
    const finished = await duelsService.finishDueRushes();
    const result = finished.find((d) => d.id === duel.id);
    assert.equal(result.winnerId, null);
    assert.deepEqual(result.scores, { challenger: 0, opponent: 0 });
    assert.equal(await score(a), 100);
    assert.equal(await score(b), 100);
  });

  it('refuse les tickets avant le départ et après la fin', async () => {
    const { a, b } = await friends();
    const { json } = await inviteRush(a, b, 50);
    await accept(b, json.id);
    const early = await buy(a, json.id, 'royale');
    assert.equal(early.res.status, 400);

    await startNow(json.id);
    const { json: ticket } = await buy(a, json.id, 'royale');
    await scratched(ticket.id);
    await over(json.id);
    assert.equal((await buy(a, json.id, 'royale')).json.error.message, 'Temps écoulé');
    assert.equal((await open(a, json.id, ticket)).res.status, 409);
  });

  it('un nouveau ticket remplace celui en cours ; mauvaise séquence et inconnu refusés', async () => {
    const { a, b } = await friends();
    const stranger = await account();
    const duel = await rushing(a, b);
    const { json: old } = await buy(a, duel.id, 'royale');
    const { json: fresh } = await buy(a, duel.id, 'etoile-filante');
    await scratched(fresh.id);
    assert.equal((await open(a, duel.id, old)).res.status, 404);
    const wrong = fresh.sequence[0] === 'A' ? 'SSSS' : 'AAAA';
    assert.equal((await open(a, duel.id, fresh, wrong)).res.status, 400);
    assert.equal((await buy(stranger, duel.id, 'royale')).res.status, 404);
    assert.equal((await open(a, duel.id, fresh)).res.status, 200);
    assert.equal((await open(a, duel.id, fresh)).res.status, 409);
  });

  it('chaque mode refuse les routes de l’autre', async () => {
    const { a, b } = await friends();
    const duel = await rushing(a, b);
    assert.equal((await reveal(a, duel.id, 'AAAA')).res.status, 400);

    const { a: c, b: d } = await friends();
    const race = await started(c, d, 'etoile-filante');
    assert.equal((await buy(c, race.id, 'royale')).res.status, 400);
  });

  it("l'abandon pendant un rush donne la mise à l'autre", async () => {
    const { a, b } = await friends(100, 100);
    const duel = await rushing(a, b, 80);
    const result = await duelsService.forfeitDuel(duel.id, b.id);
    assert.equal(result.winnerId, a.id);
    assert.equal(await score(a), 180);
    assert.equal(await score(b), 20);
  });
});
