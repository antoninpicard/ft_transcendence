import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { connect } from 'node:net';
import {
  isValidProgress,
  MAX_PROGRESS,
  MAX_RUSH_STAKE,
  MIN_RUSH_STAKE,
  otherPlayer,
  payout,
  rushWinner,
  stakeOf,
} from '../../src/services/duelRules.js';
import { findTicket } from '../../src/services/gameRules.js';
import { createGameHub } from '../../src/realtime/gameHub.js';
import { createDuelNotifier } from '../../src/realtime/duelNotifier.js';
import { routeUpgrade } from '../../src/realtime/upgrades.js';
import { isAllowedOrigin, readCookie } from '../../src/realtime/gameSocket.js';
import { duelBody } from '../../src/schemas/game.schema.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

function fakeSocket() {
  const sent = [];
  return { sent, send: (payload) => sent.push(JSON.parse(payload)) };
}

// Timers run by hand: run() fires every pending one
function manualTimers() {
  const pending = new Map();
  let next = 0;
  return {
    setTimer: (fn) => {
      const id = ++next;
      pending.set(id, fn);
      return id;
    },
    clearTimer: (id) => pending.delete(id),
    run: () => {
      const fns = [...pending.values()];
      pending.clear();
      for (const fn of fns) fn();
    },
    get size() {
      return pending.size;
    },
  };
}

describe('règles des duels', () => {
  it('mise les points du ticket', () => {
    assert.equal(stakeOf(findTicket('etoile-filante')), 10);
    assert.equal(stakeOf(findTicket('royale')), 50);
  });

  it('le gagnant prend la mise du perdant, sans créer de points', () => {
    const rows = payout(25, A, B);
    assert.deepEqual(rows, [
      { userId: A, delta: 25 },
      { userId: B, delta: -25 },
    ]);
    assert.equal(rows.reduce((sum, row) => sum + row.delta, 0), 0);
  });

  it("trouve l'autre joueur", () => {
    const duel = { challengerId: A, opponentId: B };
    assert.equal(otherPlayer(duel, A), B);
    assert.equal(otherPlayer(duel, B), A);
  });

  it('borne la progression', () => {
    assert.ok(isValidProgress(0));
    assert.ok(isValidProgress(MAX_PROGRESS));
    assert.ok(!isValidProgress(MAX_PROGRESS + 1));
    assert.ok(!isValidProgress(-1));
    assert.ok(!isValidProgress(1.5));
    assert.ok(!isValidProgress('3'));
  });

  it('le rush revient au plus gros total, égalité sans gagnant', () => {
    assert.equal(rushWinner(A, B, { challenger: 75, opponent: 50 }), A);
    assert.equal(rushWinner(A, B, { challenger: 10, opponent: 35 }), B);
    assert.equal(rushWinner(A, B, { challenger: 0, opponent: 0 }), null);
  });

  it('valide une invitation au rush avec une mise libre et bornée', () => {
    const rush = (stake) => duelBody.safeParse({ mode: 'rush', opponentId: A, stake });
    assert.deepEqual(rush(200).data, { mode: 'rush', opponentId: A, stake: 200 });
    assert.ok(rush(MIN_RUSH_STAKE).success);
    assert.ok(rush(MAX_RUSH_STAKE).success);
    assert.ok(!rush(MIN_RUSH_STAKE - 1).success);
    assert.ok(!rush(MAX_RUSH_STAKE + 1).success);
    assert.ok(!rush(12.5).success);
    assert.ok(!rush('100').success);
    assert.ok(!duelBody.safeParse({ mode: 'rush', opponentId: A, ticket: 'royale' }).success);
    assert.ok(!duelBody.safeParse({ mode: 'poker', opponentId: A, stake: 50 }).success);
  });

  it('valide une invitation', () => {
    // Without a mode: a race, as before the rush
    assert.deepEqual(duelBody.parse({ opponentId: A.toUpperCase(), ticket: 'royale' }), {
      mode: 'race',
      opponentId: A,
      ticket: 'royale',
    });
    assert.ok(!duelBody.safeParse({ opponentId: 'x', ticket: 'royale' }).success);
    assert.ok(!duelBody.safeParse({ opponentId: A, ticket: 'jackpot' }).success);
  });
});

describe('hub du jeu', () => {
  it('envoie à tous les onglets du joueur', () => {
    const hub = createGameHub();
    const [tab1, tab2, other] = [fakeSocket(), fakeSocket(), fakeSocket()];
    hub.connect(A, tab1);
    hub.connect(A, tab2);
    hub.connect(B, other);
    hub.send(A, { type: 'ping' });
    assert.equal(tab1.sent.length, 1);
    assert.equal(tab2.sent.length, 1);
    assert.equal(other.sent.length, 0);
  });

  it("relaie la progression à l'adversaire seulement, et seulement pendant le duel", () => {
    const hub = createGameHub();
    const [a, b, c] = [fakeSocket(), fakeSocket(), fakeSocket()];
    hub.connect(A, a);
    hub.connect(B, b);
    hub.connect(C, c);
    hub.relayProgress(A, 2);
    assert.equal(b.sent.length, 0);

    hub.joinDuel('d1', A, B);
    hub.relayProgress(A, 3);
    assert.deepEqual(b.sent, [{ type: 'duel:progress', duelId: 'd1', userId: A, count: 3 }]);
    assert.equal(a.sent.length, 0);
    assert.equal(c.sent.length, 0);

    hub.leaveDuel('d1');
    hub.relayProgress(A, 4);
    assert.equal(b.sent.length, 1);
  });

  it("déclare l'abandon d'un joueur parti pendant le délai de grâce", () => {
    const timers = manualTimers();
    const abandoned = [];
    const hub = createGameHub({ ...timers, onAbandon: (...args) => abandoned.push(args) });
    const a = fakeSocket();
    hub.connect(A, a);
    hub.connect(B, fakeSocket());
    hub.joinDuel('d1', A, B);
    hub.disconnect(A, a);
    timers.run();
    assert.deepEqual(abandoned, [['d1', A]]);
  });

  it('ne déclare pas abandon si le joueur revient à temps', () => {
    const timers = manualTimers();
    const abandoned = [];
    const hub = createGameHub({ ...timers, onAbandon: (...args) => abandoned.push(args) });
    const a = fakeSocket();
    hub.connect(A, a);
    hub.connect(B, fakeSocket());
    hub.joinDuel('d1', A, B);
    hub.disconnect(A, a);
    hub.connect(A, fakeSocket());
    timers.run();
    assert.deepEqual(abandoned, []);
  });

  it("un onglet fermé n'est pas un abandon tant qu'un autre reste ouvert", () => {
    const timers = manualTimers();
    const hub = createGameHub({ ...timers });
    const [tab1, tab2] = [fakeSocket(), fakeSocket()];
    hub.connect(A, tab1);
    hub.connect(A, tab2);
    hub.connect(B, fakeSocket());
    hub.joinDuel('d1', A, B);
    hub.disconnect(A, tab1);
    assert.equal(timers.size, 0);
  });

  it('un joueur sans socket au début du duel a le même délai', () => {
    const timers = manualTimers();
    const abandoned = [];
    const hub = createGameHub({ ...timers, onAbandon: (...args) => abandoned.push(args) });
    hub.connect(A, fakeSocket());
    hub.joinDuel('d1', A, B);
    timers.run();
    assert.deepEqual(abandoned, [['d1', B]]);
  });

  it('la fin du duel annule le délai de grâce', () => {
    const timers = manualTimers();
    const abandoned = [];
    const hub = createGameHub({ ...timers, onAbandon: (...args) => abandoned.push(args) });
    const a = fakeSocket();
    hub.connect(A, a);
    hub.connect(B, fakeSocket());
    hub.joinDuel('d1', A, B);
    hub.disconnect(A, a);
    hub.leaveDuel('d1');
    timers.run();
    assert.deepEqual(abandoned, []);
  });
});

describe('notifications des duels', () => {
  const duel = {
    id: 'd1',
    challenger: { id: A, username: 'a' },
    opponent: { id: B, username: 'b' },
    serverNow: new Date().toISOString(),
    startsAt: new Date().toISOString(),
  };

  function setup(service = {}) {
    const hub = createGameHub();
    const a = fakeSocket();
    const b = fakeSocket();
    hub.connect(A, a);
    hub.connect(B, b);
    const notifier = createDuelNotifier(hub, { service, log: { error: () => {} } });
    return { hub, a, b, notifier };
  }

  it("invite seulement l'adversaire", () => {
    const { a, b, notifier } = setup();
    notifier.invited(duel);
    assert.equal(a.sent.length, 0);
    assert.equal(b.sent[0].type, 'duel:invite');
  });

  it('sert la séquence aux deux joueurs à la fin du compte à rebours, pas avant', async () => {
    const { a, b, notifier } = setup();
    notifier.accepted(duel, 'ASDF');
    assert.deepEqual(a.sent.map((e) => e.type), ['duel:accepted']);
    assert.equal(JSON.stringify(a.sent).includes('ASDF'), false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(a.sent[1], { type: 'duel:start', duelId: 'd1', sequence: 'ASDF' });
    assert.deepEqual(b.sent[1], { type: 'duel:start', duelId: 'd1', sequence: 'ASDF' });
    notifier.close();
  });

  it('ne sert pas la séquence d’un duel fermé pendant le compte à rebours', async () => {
    const { a, notifier } = setup();
    notifier.accepted({ ...duel, startsAt: new Date(Date.now() + 5).toISOString() }, 'ASDF');
    notifier.closed({ id: 'd1', status: 'expired', challengerId: A, opponentId: B });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(a.sent.map((e) => e.type), ['duel:accepted', 'duel:closed']);
  });

  it('rush : donne le départ sans séquence, puis compte les points à la fin', async () => {
    const t = Date.now();
    const rush = {
      ...duel,
      mode: 'rush',
      serverNow: new Date(t).toISOString(),
      startsAt: new Date(t).toISOString(),
      endsAt: new Date(t + 5).toISOString(),
    };
    const result = { ...rush, status: 'finished', winnerId: A, scores: { challenger: 50, opponent: 25 } };
    const finishes = [];
    const { a, b, notifier } = setup({
      finishRush: async (id) => {
        finishes.push(id);
        return result;
      },
    });
    notifier.accepted(rush, null);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(a.sent[1], { type: 'duel:start', duelId: 'd1', sequence: null });
    // The end comes after the grace (1 s)
    assert.deepEqual(finishes, []);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    assert.deepEqual(finishes, ['d1']);
    assert.deepEqual(b.sent.at(-1), { type: 'duel:finished', duel: result });
  });

  it('rush : annonce les points aux deux joueurs', () => {
    const { a, b, notifier } = setup();
    notifier.scored({ ...duel, scores: { challenger: 10, opponent: 0 } });
    const event = { type: 'duel:score', duelId: 'd1', scores: { challenger: 10, opponent: 0 } };
    assert.deepEqual(a.sent, [event]);
    assert.deepEqual(b.sent, [event]);
  });

  it('le nettoyage termine aussi les rushs dont le minuteur est perdu', async () => {
    const result = { ...duel, mode: 'rush', status: 'finished', winnerId: null };
    const { a, notifier } = setup({ expireStale: async () => [], finishDueRushes: async () => [result] });
    await notifier.sweep();
    assert.deepEqual(a.sent, [{ type: 'duel:finished', duel: result }]);
  });

  it("enregistre l'abandon et annonce le résultat", async () => {
    const finishedDuel = { ...duel, status: 'forfeit', winnerId: B };
    const calls = [];
    const { a, b, hub, notifier } = setup({
      forfeitDuel: async (...args) => {
        calls.push(args);
        return finishedDuel;
      },
    });
    hub.joinDuel('d1', A, B);
    await notifier.abandon('d1', A);
    assert.deepEqual(calls, [['d1', A]]);
    assert.deepEqual(a.sent.at(-1), { type: 'duel:finished', duel: finishedDuel });
    assert.deepEqual(b.sent.at(-1), { type: 'duel:finished', duel: finishedDuel });
    assert.equal(hub.duelOf(A), null);
  });

  it('annonce les duels expirés', async () => {
    const { a, b, notifier } = setup({
      expireStale: async () => [{ id: 'd1', status: 'expired', challengerId: A, opponentId: B }],
      finishDueRushes: async () => [],
    });
    await notifier.sweep();
    assert.deepEqual(a.sent, [{ type: 'duel:closed', duelId: 'd1', status: 'expired' }]);
    assert.deepEqual(b.sent, [{ type: 'duel:closed', duelId: 'd1', status: 'expired' }]);
  });
});

describe('socket du jeu', () => {
  it('lit le cookie de session', () => {
    assert.equal(readCookie('theme=dark; sid=abc%3D; x=1', 'sid'), 'abc=');
    assert.equal(readCookie('sidx=1', 'sid'), null);
    assert.equal(readCookie(undefined, 'sid'), null);
  });

  it("refuse une page d'un autre site", () => {
    const req = (origin, host = 'app.test') => ({ headers: { origin, host } });
    assert.ok(isAllowedOrigin(req(undefined), ['https://front.test']));
    assert.ok(isAllowedOrigin(req('https://front.test'), ['https://front.test']));
    assert.ok(isAllowedOrigin(req('https://app.test'), ['https://front.test']));
    assert.ok(!isAllowedOrigin(req('https://evil.test'), ['https://front.test']));
    assert.ok(isAllowedOrigin(req('https://evil.test'), '*'));
  });

  it('route chaque chemin vers son serveur et refuse les autres', async () => {
    const server = createServer().listen(0);
    await once(server, 'listening');
    const hits = [];
    routeUpgrade(server, '/ws', (_req, socket) => {
      hits.push('badge');
      socket.destroy();
    });
    routeUpgrade(server, '/ws/game', (_req, socket) => {
      hits.push('game');
      socket.destroy();
    });

    const upgrade = (path) =>
      new Promise((resolve) => {
        const socket = connect(server.address().port, '127.0.0.1');
        let data = '';
        socket.on('data', (chunk) => (data += chunk));
        socket.on('close', () => resolve(data));
        socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
      });

    await upgrade('/ws?x=1');
    await upgrade('/ws/game');
    assert.match(await upgrade('/ws/other'), /404/);
    assert.deepEqual(hits, ['badge', 'game']);
    server.close();
  });
});
