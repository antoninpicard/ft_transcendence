// Pushes the duel events to both players through the game hub, once the service has changed
// the database. A client that missed an event (no socket, server restart) catches up with
// GET /api/game/duels/current.
import * as duels from '../services/duels.service.js';

export function createDuelNotifier(hub, { service = duels, now = Date.now, log = console } = {}) {
  const startTimers = new Map(); // duelId -> timer that serves the sequence

  const both = (duel, event) => {
    hub.send(duel.challenger.id, event);
    hub.send(duel.opponent.id, event);
  };

  function invited(duel) {
    hub.send(duel.opponent.id, { type: 'duel:invite', duel });
  }

  // The countdown runs on the clients; the sequence is only sent once it is over
  function accepted(duel, sequence) {
    hub.joinDuel(duel.id, duel.challenger.id, duel.opponent.id);
    both(duel, { type: 'duel:accepted', duel });
    const skew = now() - new Date(duel.serverNow).getTime();
    const delay = Math.max(0, new Date(duel.startsAt).getTime() + skew - now());
    const timer = setTimeout(() => {
      startTimers.delete(duel.id);
      if (hub.duelOf(duel.challenger.id)?.duelId !== duel.id) return;
      both(duel, { type: 'duel:start', duelId: duel.id, sequence });
    }, delay);
    timer.unref?.();
    startTimers.set(duel.id, timer);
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
  }

  function stopStart(duelId) {
    clearTimeout(startTimers.get(duelId));
    startTimers.delete(duelId);
  }

  function close() {
    for (const timer of startTimers.values()) clearTimeout(timer);
    startTimers.clear();
  }

  return { invited, accepted, finished, closed, abandon, sweep, close };
}
