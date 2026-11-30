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
