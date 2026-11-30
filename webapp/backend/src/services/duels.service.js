// 1v1 duels, stored in duels / duel_seats / duel_results (migration 010). Every state change
// is a conditional UPDATE, so two parallel calls (two reveals, a reveal and the expiry sweep)
// cannot both win. Times are compared with the database clock only.
import { query, queryOne, transaction } from '../db/pool.js';
import { isUniqueViolation, PG_FOREIGN_KEY_VIOLATION } from '../db/errors.js';
import { AppError } from '../utils/AppError.js';
import { areFriends } from './friends.service.js';
import { scoreOf } from './game.service.js';
import { drawSequence, findTicket, minRevealMs } from './gameRules.js';
import { COUNTDOWN_MS, DUEL_TTL_MS, INVITE_TTL_MS, payout, stakeOf } from './duelRules.js';

const secs = (ms) => ms / 1000;

// The sequence is only part of the view once the countdown is over
const DUEL_VIEW = `
  SELECT d.id, d.ticket, d.stake, d.status,
         d.challenger_id AS "challengerId", d.opponent_id AS "opponentId",
         json_build_object('id', c.id, 'username', c.username) AS challenger,
         json_build_object('id', o.id, 'username', o.username) AS opponent,
         d.winner_id AS "winnerId",
         d.created_at AS "createdAt", d.started_at AS "startsAt", d.finished_at AS "finishedAt",
         CASE WHEN d.status = 'active' AND d.started_at <= now() THEN d.sequence END AS sequence,
         CASE WHEN d.winner_id IS NOT NULL
              THEN GREATEST(0, round(extract(epoch FROM d.finished_at - d.started_at) * 1000))::int
         END AS "durationMs",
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

// Sends an invite. The challenger is seated right away (one open duel at a time); the stake
// is checked here for a clear error, and checked again for good on accept.
export async function createDuel(challengerId, opponentId, ticketId) {
  if (challengerId === opponentId) throw AppError.badRequest('Impossible de se défier soi-même');
  if (!(await areFriends(challengerId, opponentId))) {
    throw AppError.forbidden('Vous ne pouvez défier que vos amis');
  }
  const ticket = findTicket(ticketId);
  const stake = stakeOf(ticket);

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
      `INSERT INTO duels (challenger_id, opponent_id, ticket, stake) VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [challengerId, opponentId, ticket.id, stake],
    );
    await seat(client, challengerId, rows[0].id);
    return rows[0].id;
  }).catch(mapForeignKey);

  return getDuel(duelId);
}

// Accepts an invite: seats the opponent, checks both stakes, draws the sequence and starts
// the countdown. Returns the view (without the sequence) and the sequence, served at startsAt.
export async function acceptDuel(userId, duelId) {
  return transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT ticket, stake, status, challenger_id AS "challengerId",
              created_at > now() - make_interval(secs => $3) AS fresh
         FROM duels WHERE id = $1 AND opponent_id = $2
          FOR UPDATE`,
      [duelId, userId, secs(INVITE_TTL_MS)],
    );
    const duel = rows[0];
    if (!duel) throw AppError.notFound('Duel introuvable');
    if (duel.status !== 'pending') throw AppError.conflict("Ce duel n'est plus en attente");
    if (!duel.fresh) throw AppError.notFound('Invitation expirée');

    await seat(client, userId, duelId);
    // Both players are seated: their scores cannot drop until this duel is over
    await requireStake(client, userId, duel.stake, 'Solde insuffisant pour cette mise', { own: true });
    await requireStake(client, duel.challengerId, duel.stake, "Votre adversaire n'a plus assez de points");

    const sequence = drawSequence(findTicket(duel.ticket).keys);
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

// A correct reveal: the first one wins the duel and the stake of the other player
export async function revealDuel(userId, duelId, keys) {
  const won = await transaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE duels SET status = 'finished', winner_id = $2, finished_at = now()
        WHERE id = $1 AND status = 'active' AND $2 IN (challenger_id, opponent_id)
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

// Drops the invites nobody answered and the duels nobody won in time (no points move).
// Returns the closed duels, for the notifications.
export async function expireStale() {
  const { rows } = await query(
    `WITH expired AS (
       UPDATE duels SET status = 'expired', finished_at = now()
        WHERE (status = 'pending' AND created_at <= now() - make_interval(secs => $1))
           OR (status = 'active' AND started_at <= now() - make_interval(secs => $2))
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
    `SELECT status, sequence, winner_id AS "winnerId",
            started_at > now() AS "notStarted",
            started_at <= now() - make_interval(secs => $3) AS expired,
            started_at > now() - make_interval(secs => $4) AS "tooFast"
       FROM duels WHERE id = $1 AND $2 IN (challenger_id, opponent_id)`,
    [duelId, userId, secs(DUEL_TTL_MS), secs(minRevealMs(keys))],
  );
  // Someone else's duel reads as missing
  if (!duel) return AppError.notFound('Duel introuvable');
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
