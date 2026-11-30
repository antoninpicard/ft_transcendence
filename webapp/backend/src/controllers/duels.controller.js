import * as duels from '../services/duels.service.js';
import { getLeaderboard } from '../services/game.service.js';

const notifier = (req) => req.app.locals.duelNotifier;

export async function current(req, res) {
  res.json(await duels.getCurrent(req.user.id));
}

export async function create(req, res) {
  const { opponentId, ...choice } = req.body;
  const duel = await duels.createDuel(req.user.id, opponentId, choice);
  notifier(req).invited(duel);
  res.status(201).json(duel);
}

// The sequence is not in the answer: the game socket serves it when the countdown ends,
// and GET /duels/current returns it from then on
export async function accept(req, res) {
  const { duel, sequence } = await duels.acceptDuel(req.user.id, req.params.id);
  notifier(req).accepted(duel, sequence);
  res.json(duel);
}

export async function cancel(req, res) {
  const duel = await duels.cancelDuel(req.user.id, req.params.id);
  notifier(req).closed({
    id: duel.id,
    status: duel.status,
    challengerId: duel.challenger.id,
    opponentId: duel.opponent.id,
  });
  res.json(duel);
}

// Like a ticket reveal, the updated leaderboard comes with the result
export async function reveal(req, res) {
  const duel = await duels.revealDuel(req.user.id, req.params.id, req.body.keys);
  notifier(req).finished(duel);
  res.json({ duel, leaderboard: await getLeaderboard(req.user.id) });
}

// Rush: a ticket of the duel. Like a solo ticket, the points stay secret until the reveal.
export async function startRushTicket(req, res) {
  res.status(201).json(await duels.startRushTicket(req.user.id, req.params.id, req.body.ticket));
}

export async function revealRushTicket(req, res) {
  const { duel, ...result } = await duels.revealRushTicket(
    req.user.id,
    req.params.id,
    req.params.ticketId,
    req.body.keys,
  );
  notifier(req).scored(duel);
  res.json(result);
}
