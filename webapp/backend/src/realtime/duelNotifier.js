// Pushes the duel events to both players through the game hub, once the service has changed
// the database. A client that missed an event (no socket, server restart) catches up with
// GET /api/game/duels/current.
import * as duels from '../services/duels.service.js';
import { RUSH_GRACE_MS } from '../services/duelRules.js';

export function createDuelNotifier(hub, { service = duels, now = Date.now, log = console } = {}) {
  const startTimers = new Map(); // duelId -> timer that serves the sequence (race) or the go (rush)
  const endTimers = new Map(); // duelId -> timer that scores a rush once it is over

  const both = (duel, event) => {
    hub.send(duel.challenger.id, event);
    hub.send(duel.opponent.id, event);
  };

  function invited(duel) {
    hub.send(duel.opponent.id, { type: 'duel:invite', duel });
  }

  // Delay until a server time, read with the server clock of the view
  const delayUntil = (duel, time, extraMs = 0) => {
    const skew = now() - new Date(duel.serverNow).getTime();
    return Math.max(0, new Date(time).getTime() + skew + extraMs - now());
  };

  // The countdown runs on the clients; the race sequence is only sent once it is over (a
  // rush gets the go without a sequence: each player buys tickets from then on)
  function accepted(duel, sequence) {
    hub.joinDuel(duel.id, duel.challenger.id, duel.opponent.id);
    both(duel, { type: 'duel:accepted', duel });
    const timer = setTimeout(() => {
      startTimers.delete(duel.id);
      if (hub.duelOf(duel.challenger.id)?.duelId !== duel.id) return;
      both(duel, { type: 'duel:start', duelId: duel.id, sequence });
    }, delayUntil(duel, duel.startsAt));
    timer.unref?.();
    startTimers.set(duel.id, timer);
    if (duel.mode === 'rush') {
      // Scored a moment after the grace, so the last reveals in flight count
      const end = setTimeout(() => {
        endTimers.delete(duel.id);
        finishRush(duel.id);
      }, delayUntil(duel, duel.endsAt, RUSH_GRACE_MS + 100));
      end.unref?.();
      endTimers.set(duel.id, end);
    }
  }

  // Rush: a ticket was revealed, both players see the new totals
  function scored(duel) {
    both(duel, { type: 'duel:score', duelId: duel.id, scores: duel.scores });
  }

  async function finishRush(duelId) {
    try {
      const duel = await service.finishRush(duelId);
      if (duel) finished(duel);
    } catch (err) {
      log.error('Fin de rush non enregistrée :', err);
    }
  }

  function finished(duel) {
    stopStart(duel.id);
    hub.leaveDuel(duel.id);
    both(duel, { type: 'duel:finished', duel });
  }

  // Declined, cancelled or expired: nobody won, no points moved
  function closed({ id, status, challengerId, opponentId }) {
    stopStart(id);
    hub.leaveDuel(id);
    const event = { type: 'duel:closed', duelId: id, status };
    hub.send(challengerId, event);
    hub.send(opponentId, event);
  }

  async function abandon(duelId, leaverId) {
    try {
      const duel = await service.forfeitDuel(duelId, leaverId);
      if (duel) finished(duel);
      else hub.leaveDuel(duelId);
    } catch (err) {
      log.error('Abandon de duel non enregistré :', err);
    }
  }

  async function sweep() {
    for (const duel of await service.expireStale()) closed(duel);
    // A rush whose end timer was lost (server restart)
    for (const duel of await service.finishDueRushes()) finished(duel);
  }

  function stopStart(duelId) {
    clearTimeout(startTimers.get(duelId));
    startTimers.delete(duelId);
    clearTimeout(endTimers.get(duelId));
    endTimers.delete(duelId);
  }

  function close() {
    for (const timer of [...startTimers.values(), ...endTimers.values()]) clearTimeout(timer);
    startTimers.clear();
    endTimers.clear();
  }

  return { invited, accepted, scored, finished, closed, abandon, sweep, close };
}
