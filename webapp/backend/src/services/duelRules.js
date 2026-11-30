// Rules of the 1v1 duels, as pure values and functions: no HTTP, no SQL
// (tested in tests/unit/duelRules.test.js)

// An invite not answered within this delay is dropped
export const INVITE_TTL_MS = 60_000;

// Countdown between the accept and the moment the sequence is served
export const COUNTDOWN_MS = 3_000;

// A duel nobody wins within this delay after the countdown ends pays nothing
export const DUEL_TTL_MS = 60_000;

// A player with no game socket open for this long during a duel loses it
export const FORFEIT_GRACE_MS = 10_000;

// Longest sequence a progress message can report
export const MAX_PROGRESS = 32;

// The stake is the ticket's points: a harder sequence risks more
export function stakeOf(ticket) {
  return ticket.points;
}

// The two duel_results rows of a finished duel
export function payout(stake, winnerId, loserId) {
  return [
    { userId: winnerId, delta: stake },
    { userId: loserId, delta: -stake },
  ];
}

export function otherPlayer(duel, userId) {
  return duel.challengerId === userId ? duel.opponentId : duel.challengerId;
}

export function isValidProgress(count) {
  return Number.isInteger(count) && count >= 0 && count <= MAX_PROGRESS;
}

// --- Rush mode: the most points in 30 seconds ---

export const DUEL_MODES = Object.freeze(['race', 'rush']);

export const RUSH_MS = 30_000;

// A reveal sent just before the end still counts if it reaches the server within this delay;
// the rush is scored once it is over
export const RUSH_GRACE_MS = 1_000;

// Stakes offered by the front; any whole amount between the bounds is accepted
export const RUSH_STAKES = Object.freeze([50, 100, 200, 500]);
export const MIN_RUSH_STAKE = 10;
export const MAX_RUSH_STAKE = 100_000;

// The player with the higher total, or null for a draw
export function rushWinner(challengerId, opponentId, scores) {
  if (scores.challenger === scores.opponent) return null;
  return scores.challenger > scores.opponent ? challengerId : opponentId;
}
