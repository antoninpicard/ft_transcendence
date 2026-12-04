// 1v1 duels, stored in duels / duel_seats / duel_results / duel_tickets (migration 010), in
// two modes: race (same ticket, first correct reveal wins) and rush (most points in 30 s).
// Every state change is a conditional UPDATE, so two parallel calls (two reveals, a reveal
// and the expiry sweep) cannot both win. Times are compared with the database clock only.
import { query, queryOne, transaction } from '../db/pool.js';
import { isUniqueViolation, PG_FOREIGN_KEY_VIOLATION } from '../db/errors.js';
import { AppError } from '../utils/AppError.js';
import { areFriends } from './friends.service.js';
import { scoreOf } from './game.service.js';
import { drawSequence, findTicket, minRevealMs } from './gameRules.js';
import {
  COUNTDOWN_MS,
  DUEL_TTL_MS,
  INVITE_TTL_MS,
  payout,
  RUSH_GRACE_MS,
  RUSH_MS,
  rushWinner,
  stakeOf,
} from './duelRules.js';

const secs = (ms) => ms / 1000;

// Points of each player in a rush (revealed tickets only)
const RUSH_SCORES = `
  SELECT COALESCE(SUM(t.points) FILTER (WHERE t.user_id = d.challenger_id), 0)::int AS challenger,
         COALESCE(SUM(t.points) FILTER (WHERE t.user_id = d.opponent_id), 0)::int AS opponent
    FROM duel_tickets t
   WHERE t.duel_id = d.id AND t.revealed_at IS NOT NULL`;

// The race sequence is only part of the view once the countdown is over
const DUEL_VIEW = `
  SELECT d.id, d.mode, d.ticket, d.stake, d.status,
         d.challenger_id AS "challengerId", d.opponent_id AS "opponentId",
         json_build_object('id', c.id, 'username', c.username) AS challenger,
         json_build_object('id', o.id, 'username', o.username) AS opponent,
         d.winner_id AS "winnerId",
         d.created_at AS "createdAt", d.started_at AS "startsAt", d.finished_at AS "finishedAt",
         CASE WHEN d.status = 'active' AND d.started_at <= now() THEN d.sequence END AS sequence,
         CASE WHEN d.mode = 'race' AND d.winner_id IS NOT NULL
              THEN GREATEST(0, round(extract(epoch FROM d.finished_at - d.started_at) * 1000))::int
         END AS "durationMs",
         CASE WHEN d.mode = 'rush' THEN d.started_at + make_interval(secs => ${secs(RUSH_MS)}) END AS "endsAt",
         CASE WHEN d.mode = 'rush' THEN (SELECT row_to_json(s) FROM (${RUSH_SCORES}) s) END AS scores,
         now() AS "serverNow"
    FROM duels d
    JOIN users c ON c.id = d.challenger_id
    JOIN users o ON o.id = d.opponent_id`;

function toView(row) {
  if (!row) return null;
  const { challengerId, opponentId, ...view } = row;
  return view;
}

export async function getDuel(duelId, db = { query }) {
  const { rows } = await db.query(`${DUEL_VIEW} WHERE d.id = $1`, [duelId]);
  return toView(rows[0]);
}

// The caller's open duel (sent or being played), the invites waiting for them, and their score
export async function getCurrent(userId) {
  const duel = await queryOne(
    `${DUEL_VIEW} WHERE d.id = (SELECT duel_id FROM duel_seats WHERE user_id = $1)`,
    [userId],
  );
  const { rows: invites } = await query(
    `${DUEL_VIEW}
      WHERE d.opponent_id = $1 AND d.status = 'pending'
        AND d.created_at > now() - make_interval(secs => $2)
      ORDER BY d.created_at DESC`,
    [userId, secs(INVITE_TTL_MS)],
  );
  return { duel: toView(duel), invites: invites.map(toView), score: await scoreOf(userId) };
}

// The duel a player is playing, for the game socket after a restart: { duelId, opponentId }
export async function findActiveDuel(userId) {
  return (
    (await queryOne(
      `SELECT d.id AS "duelId",
              CASE WHEN d.challenger_id = $1 THEN d.opponent_id ELSE d.challenger_id END AS "opponentId"
         FROM duel_seats s JOIN duels d ON d.id = s.duel_id
        WHERE s.user_id = $1 AND d.status = 'active'`,
      [userId],
    )) ?? null
  );
}

// Sends an invite: { mode: 'race', ticket } or { mode: 'rush', stake }. The challenger is
// seated right away (one open duel at a time); the stake is checked here for a clear error,
// and checked again for good on accept.
export async function createDuel(challengerId, opponentId, { mode = 'race', ticket: ticketId, stake: rushStake }) {
  if (challengerId === opponentId) throw AppError.badRequest('Impossible de se défier soi-même');
  if (!(await areFriends(challengerId, opponentId))) {
    throw AppError.forbidden('Vous ne pouvez défier que vos amis');
  }
  const ticket = mode === 'race' ? findTicket(ticketId) : null;
  const stake = ticket ? stakeOf(ticket) : rushStake;

  const duelId = await transaction(async (client) => {
    await requireStake(client, challengerId, stake, 'Solde insuffisant pour cette mise', { own: true });
    await requireStake(client, opponentId, stake, "Votre adversaire n'a pas assez de points pour cette mise");
    const busy = await client.query(
      `SELECT 1 FROM duel_seats s JOIN duels d ON d.id = s.duel_id
        WHERE s.user_id = $1 AND d.status = 'active'`,
      [opponentId],
    );
    if (busy.rowCount > 0) throw AppError.conflict('Votre adversaire est déjà en duel');

    const { rows } = await client.query(
      `INSERT INTO duels (challenger_id, opponent_id, mode, ticket, stake) VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [challengerId, opponentId, mode, ticket?.id ?? null, stake],
    );
    await seat(client, challengerId, rows[0].id);
    return rows[0].id;
  }).catch(mapForeignKey);

  return getDuel(duelId);
}

// Accepts an invite: seats the opponent, checks both stakes, draws the race sequence and
// starts the countdown. Returns the view (without the sequence) and the sequence (null for a
// rush), served at startsAt.
export async function acceptDuel(userId, duelId) {
  return transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT mode, ticket, stake, status, challenger_id AS "challengerId",
              created_at > now() - make_interval(secs => $3) AS fresh
         FROM duels WHERE id = $1 AND opponent_id = $2
          FOR UPDATE`,
      [duelId, userId, secs(INVITE_TTL_MS)],
    );
    const duel = rows[0];
    if (!duel) throw AppError.notFound('Duel introuvable');
    if (duel.status !== 'pending') throw AppError.conflict("Ce duel n'est plus en attente");
    if (!duel.fresh) throw AppError.notFound('Invitation expirée');
    // The friendship may have ended since the invite was sent
    if (!(await areFriends(userId, duel.challengerId))) {
      throw AppError.forbidden("Vous n'êtes plus amis");
    }

    await seat(client, userId, duelId);
    // Both players are seated: their scores cannot drop until this duel is over
    await requireStake(client, userId, duel.stake, 'Solde insuffisant pour cette mise', { own: true });
    await requireStake(client, duel.challengerId, duel.stake, "Votre adversaire n'a plus assez de points");

    // A rush has no shared sequence: each player draws a ticket at a time
    const sequence = duel.mode === 'race' ? drawSequence(findTicket(duel.ticket).keys) : null;
    await client.query(
      `UPDATE duels SET status = 'active', sequence = $2,
                        started_at = now() + make_interval(secs => $3)
        WHERE id = $1`,
      [duelId, sequence, secs(COUNTDOWN_MS)],
    );
    return { duel: await getDuel(duelId, client), sequence };
  });
}

// Withdraws an invite (challenger) or declines it (opponent)
export async function cancelDuel(userId, duelId) {
  const closed = await transaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE duels
          SET status = CASE WHEN challenger_id = $2 THEN 'cancelled' ELSE 'declined' END,
              finished_at = now()
        WHERE id = $1 AND $2 IN (challenger_id, opponent_id) AND status = 'pending'
        RETURNING id`,
      [duelId, userId],
    );
    if (rows.length === 0) return false;
    await client.query('DELETE FROM duel_seats WHERE duel_id = $1', [duelId]);
    return true;
  });
  if (!closed) {
    const duel = await queryOne(
      'SELECT 1 FROM duels WHERE id = $1 AND $2 IN (challenger_id, opponent_id)',
      [duelId, userId],
    );
    if (!duel) throw AppError.notFound('Duel introuvable');
    throw AppError.conflict("Ce duel n'est plus en attente");
  }
  return getDuel(duelId);
}

// Race: a correct reveal. The first one wins the duel and the stake of the other player
export async function revealDuel(userId, duelId, keys) {
  const won = await transaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE duels SET status = 'finished', winner_id = $2, finished_at = now()
        WHERE id = $1 AND mode = 'race' AND status = 'active' AND $2 IN (challenger_id, opponent_id)
          AND sequence = $3
          AND started_at <= now() - make_interval(secs => $4)
          AND started_at > now() - make_interval(secs => $5)
        RETURNING challenger_id AS "challengerId", opponent_id AS "opponentId", stake`,
      [duelId, userId, keys, secs(minRevealMs(keys)), secs(DUEL_TTL_MS)],
    );
    if (rows.length === 0) return false;
    await settle(client, duelId, rows[0], userId);
    return true;
  });
  if (!won) throw await whyNotRevealed(userId, duelId, keys);
  return getDuel(duelId);
}

// A player left during the duel (no game socket for FORFEIT_GRACE_MS): the other one wins.
// Returns the view, or null when the duel was already over.
export async function forfeitDuel(duelId, leaverId) {
  const done = await transaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE duels
          SET status = 'forfeit', finished_at = now(),
              winner_id = CASE WHEN challenger_id = $2 THEN opponent_id ELSE challenger_id END
        WHERE id = $1 AND status = 'active' AND $2 IN (challenger_id, opponent_id)
        RETURNING challenger_id AS "challengerId", opponent_id AS "opponentId", stake, winner_id AS "winnerId"`,
      [duelId, leaverId],
    );
    if (rows.length === 0) return false;
    await settle(client, duelId, rows[0], rows[0].winnerId);
    return true;
  });
  return done ? getDuel(duelId) : null;
}

// --- Rush ---

const RUSH_OPEN = `d.mode = 'rush' AND d.status = 'active' AND $2 IN (d.challenger_id, d.opponent_id)`;

// Rush: buys a ticket for the duel. The server draws its sequence and keeps its points secret
// until the reveal; a ticket in progress is replaced. Only between the start and the end.
export async function startRushTicket(userId, duelId, ticketId) {
  const ticket = findTicket(ticketId);
  const play = await queryOne(
    `INSERT INTO duel_tickets (duel_id, user_id, ticket, points, sequence)
     SELECT d.id, $2, $3, $4, $5 FROM duels d
      WHERE d.id = $1 AND ${RUSH_OPEN}
        AND d.started_at <= now() AND now() < d.started_at + make_interval(secs => $6)
     ON CONFLICT (duel_id, user_id) WHERE revealed_at IS NULL
     DO UPDATE SET id = gen_random_uuid(), ticket = EXCLUDED.ticket, points = EXCLUDED.points,
                   sequence = EXCLUDED.sequence, created_at = now()
     RETURNING id, ticket, sequence`,
    [duelId, userId, ticket.id, ticket.points, drawSequence(ticket.keys), secs(RUSH_MS)],
  );
  if (play) return play;
  throw await whyRushClosed(userId, duelId);
}

// Rush: reveals a ticket of the duel. The duel row is share-locked, so finishRush (which
// locks it for update) scores the rush only once every reveal in flight is committed.
export async function revealRushTicket(userId, duelId, playId, keys) {
  const revealed = await transaction(async (client) => {
    const open = await client.query(
      `SELECT 1 FROM duels d
        WHERE d.id = $1 AND ${RUSH_OPEN}
          AND now() <= d.started_at + make_interval(secs => $3)
          FOR SHARE`,
      [duelId, userId, secs(RUSH_MS + RUSH_GRACE_MS)],
    );
    if (open.rowCount === 0) return null;
    const { rows } = await client.query(
      `UPDATE duel_tickets SET revealed_at = now()
        WHERE id = $1 AND duel_id = $2 AND user_id = $3 AND revealed_at IS NULL
          AND sequence = $4
          AND created_at <= now() - make_interval(secs => $5)
        RETURNING ticket, points`,
      [playId, duelId, userId, keys, secs(minRevealMs(keys))],
    );
    return rows[0] ?? false;
  });
  if (revealed === null) throw await whyRushClosed(userId, duelId);
  if (revealed === false) throw await whyRushTicketRefused(userId, duelId, playId, keys);
  const duel = await getDuel(duelId);
  return { ...revealed, scores: duel.scores, duel };
}

// Rush: scores a rush that is over (end + grace) and pays the stake. Returns the view, or
// null when it is not over yet or already scored.
export async function finishRush(duelId) {
  const done = await transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT challenger_id AS "challengerId", opponent_id AS "opponentId", stake
         FROM duels
        WHERE id = $1 AND mode = 'rush' AND status = 'active'
          AND now() > started_at + make_interval(secs => $2)
          FOR UPDATE`,
      [duelId, secs(RUSH_MS + RUSH_GRACE_MS)],
    );
    const duel = rows[0];
    if (!duel) return false;
    // A new statement after the lock: it sees every reveal committed before
    const { rows: scoreRows } = await client.query(
      `SELECT s.* FROM duels d, LATERAL (${RUSH_SCORES}) s WHERE d.id = $1`,
      [duelId],
    );
    const winnerId = rushWinner(duel.challengerId, duel.opponentId, scoreRows[0]);
    await client.query(
      `UPDATE duels SET status = 'finished', winner_id = $2, finished_at = now() WHERE id = $1`,
      [duelId, winnerId],
    );
    await settle(client, duelId, duel, winnerId);
    return true;
  });
  return done ? getDuel(duelId) : null;
}

// Rush: scores every rush that is over (for the sweep, in case a timer was lost)
export async function finishDueRushes() {
  const { rows } = await query(
    `SELECT id FROM duels
      WHERE mode = 'rush' AND status = 'active'
        AND now() > started_at + make_interval(secs => $1)`,
    [secs(RUSH_MS + RUSH_GRACE_MS)],
  );
  const finished = [];
  for (const { id } of rows) {
    const duel = await finishRush(id);
    if (duel) finished.push(duel);
  }
  return finished;
}

async function whyRushClosed(userId, duelId) {
  const duel = await queryOne(
    `SELECT mode, status, started_at > now() AS "notStarted"
       FROM duels WHERE id = $1 AND $2 IN (challenger_id, opponent_id)`,
    [duelId, userId],
  );
  if (!duel) return AppError.notFound('Duel introuvable');
  if (duel.mode !== 'rush') return AppError.badRequest('Ce duel se joue sur un seul ticket');
  if (duel.status === 'pending') return AppError.conflict("Le duel n'a pas commencé");
  if (duel.status !== 'active') return AppError.conflict('Duel terminé');
  if (duel.notStarted) return AppError.badRequest("Le duel n'a pas commencé");
  return AppError.conflict('Temps écoulé');
}

async function whyRushTicketRefused(userId, duelId, playId, keys) {
  const play = await queryOne(
    `SELECT sequence, revealed_at IS NOT NULL AS revealed,
            created_at > now() - make_interval(secs => $4) AS "tooFast"
       FROM duel_tickets WHERE id = $1 AND duel_id = $2 AND user_id = $3`,
    [playId, duelId, userId, secs(minRevealMs(keys))],
  );
  // Replaced by a newer ticket, or someone else's
  if (!play) return AppError.notFound('Ticket introuvable');
  if (play.revealed) return AppError.conflict('Ce ticket est déjà ouvert');
  if (play.sequence !== keys) return AppError.badRequest('Séquence incorrecte');
  if (play.tooFast) return AppError.badRequest('Grattage trop rapide');
  return AppError.conflict('Ce ticket est déjà ouvert');
}

// Drops the invites nobody answered and the races nobody won in time (no points move; a
// rush always ends, see finishRush).
// Returns the closed duels, for the notifications.
export async function expireStale() {
  const { rows } = await query(
    `WITH expired AS (
       UPDATE duels SET status = 'expired', finished_at = now()
        WHERE (status = 'pending' AND created_at <= now() - make_interval(secs => $1))
           OR (status = 'active' AND mode = 'race' AND started_at <= now() - make_interval(secs => $2))
        RETURNING id, challenger_id, opponent_id
     ), freed AS (
       DELETE FROM duel_seats WHERE duel_id IN (SELECT id FROM expired)
     )
     SELECT id, 'expired' AS status, challenger_id AS "challengerId", opponent_id AS "opponentId"
       FROM expired`,
    [secs(INVITE_TTL_MS), secs(DUEL_TTL_MS)],
  );
  return rows;
}

async function settle(client, duelId, duel, winnerId) {
  if (!winnerId) {
    // A draw: nobody pays
    await client.query('DELETE FROM duel_seats WHERE duel_id = $1', [duelId]);
    return;
  }
  const loserId = winnerId === duel.challengerId ? duel.opponentId : duel.challengerId;
  const [win, loss] = payout(duel.stake, winnerId, loserId);
  await client.query(
    `INSERT INTO duel_results (duel_id, user_id, delta) VALUES ($1, $2, $3), ($1, $4, $5)`,
    [duelId, win.userId, win.delta, loss.userId, loss.delta],
  );
  await client.query('DELETE FROM duel_seats WHERE duel_id = $1', [duelId]);
}

async function seat(client, userId, duelId) {
  try {
    await client.query('INSERT INTO duel_seats (user_id, duel_id) VALUES ($1, $2)', [userId, duelId]);
  } catch (err) {
    if (isUniqueViolation(err, 'duel_seats_pkey')) throw AppError.conflict('Vous avez déjà un duel en cours');
    throw err;
  }
}

// Only the caller's own score goes in the error details
async function requireStake(client, userId, stake, message, { own = false } = {}) {
  const score = await scoreOf(userId, client);
  if (score < stake) throw AppError.badRequest(message, own ? { score, stake } : { stake });
}

function mapForeignKey(err) {
  // An account was deleted between the checks and the insert
  if (err?.code === PG_FOREIGN_KEY_VIOLATION) throw AppError.notFound('Utilisateur introuvable');
  throw err;
}

async function whyNotRevealed(userId, duelId, keys) {
  const duel = await queryOne(
    `SELECT mode, status, sequence, winner_id AS "winnerId",
            started_at > now() AS "notStarted",
            started_at <= now() - make_interval(secs => $3) AS expired,
            started_at > now() - make_interval(secs => $4) AS "tooFast"
       FROM duels WHERE id = $1 AND $2 IN (challenger_id, opponent_id)`,
    [duelId, userId, secs(DUEL_TTL_MS), secs(minRevealMs(keys))],
  );
  // Someone else's duel reads as missing
  if (!duel) return AppError.notFound('Duel introuvable');
  if (duel.mode !== 'race') return AppError.badRequest('Ce duel se joue ticket par ticket');
  if (duel.status === 'finished' || duel.status === 'forfeit') {
    return AppError.conflict('Duel déjà terminé', { winnerId: duel.winnerId });
  }
  if (duel.status === 'pending') return AppError.conflict("Le duel n'a pas commencé");
  if (duel.status !== 'active' || duel.expired) return AppError.notFound('Duel terminé ou expiré');
  if (duel.notStarted) return AppError.badRequest("Le duel n'a pas commencé");
  if (duel.sequence !== keys) return AppError.badRequest('Séquence incorrecte');
  if (duel.tooFast) return AppError.badRequest('Grattage trop rapide');
  // The state changed between the UPDATE and this SELECT (the other player won meanwhile)
  return AppError.conflict('Duel déjà terminé');
}
