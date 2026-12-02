// Who is connected to the game socket, and who is playing which duel. Holds no game state
// of its own: the database decides, this only routes messages and watches for players who
// leave during a duel (tested in tests/unit/gameHub.test.js).
import { FORFEIT_GRACE_MS } from '../services/duelRules.js';

export function createGameHub({
  graceMs = FORFEIT_GRACE_MS,
  onAbandon = () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  const sockets = new Map(); // userId -> Set of sockets (one per tab)
  const playing = new Map(); // userId -> { duelId, opponentId }
  const graceTimers = new Map(); // userId -> timer

  function send(userId, event) {
    const payload = JSON.stringify(event);
    for (const socket of sockets.get(userId) ?? []) {
      try {
        socket.send(payload);
      } catch {
        // A closing socket: its close handler cleans it up
      }
    }
  }

  function isConnected(userId) {
    return (sockets.get(userId)?.size ?? 0) > 0;
  }

  function connect(userId, socket) {
    if (!sockets.has(userId)) sockets.set(userId, new Set());
    sockets.get(userId).add(socket);
    stopGrace(userId);
  }

  function disconnect(userId, socket) {
    const set = sockets.get(userId);
    if (!set) return;
    set.delete(socket);
    if (set.size > 0) return;
    sockets.delete(userId);
    if (playing.has(userId)) startGrace(userId);
  }

  function startGrace(userId) {
    stopGrace(userId);
    const { duelId } = playing.get(userId);
    const timer = setTimer(() => {
      graceTimers.delete(userId);
      if (!isConnected(userId) && playing.get(userId)?.duelId === duelId) onAbandon(duelId, userId);
    }, graceMs);
    timer?.unref?.();
    graceTimers.set(userId, timer);
  }

  function stopGrace(userId) {
    if (!graceTimers.has(userId)) return;
    clearTimer(graceTimers.get(userId));
    graceTimers.delete(userId);
  }

  function joinDuel(duelId, a, b) {
    playing.set(a, { duelId, opponentId: b });
    playing.set(b, { duelId, opponentId: a });
    // A player already gone when the duel starts gets the same grace as one who leaves
    for (const userId of [a, b]) if (!isConnected(userId)) startGrace(userId);
  }

  function leaveDuel(duelId) {
    for (const [userId, entry] of playing) {
      if (entry.duelId !== duelId) continue;
      playing.delete(userId);
      stopGrace(userId);
    }
  }

  function duelOf(userId) {
    return playing.get(userId) ?? null;
  }

  // Progress is only shown to the opponent: the server checks the full sequence on reveal
  function relayProgress(userId, count) {
    const entry = playing.get(userId);
    if (!entry) return;
    send(entry.opponentId, { type: 'duel:progress', duelId: entry.duelId, userId, count });
  }

  function close() {
    for (const timer of graceTimers.values()) clearTimer(timer);
    graceTimers.clear();
  }

  return { send, connect, disconnect, isConnected, joinDuel, leaveDuel, duelOf, relayProgress, close };
}
