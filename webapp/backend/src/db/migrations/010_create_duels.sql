-- 1v1 duels: two friends open the same ticket (same key sequence, drawn on accept) and the
-- first correct reveal wins the stake from the other player.
CREATE TABLE duels (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket        text NOT NULL,
  stake         integer NOT NULL CHECK (stake > 0),
  -- Drawn on accept, served to the players only once started_at is reached
  sequence      text,
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'active', 'finished', 'forfeit', 'declined', 'cancelled', 'expired')),
  winner_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- End of the countdown: set on accept, in the future
  started_at    timestamptz,
  finished_at   timestamptz,
  CHECK (challenger_id <> opponent_id),
  CHECK (status = 'pending' OR status IN ('declined', 'cancelled', 'expired') OR sequence IS NOT NULL)
);

CREATE INDEX duels_opponent_pending_idx ON duels (opponent_id) WHERE status = 'pending';

-- A player sits in at most one open duel: the challenger from the invite, the opponent from
-- the accept. While seated, nothing else can take points from them, so the stake checked on
-- accept is still there when the duel is paid.
CREATE TABLE duel_seats (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  duel_id uuid NOT NULL REFERENCES duels(id) ON DELETE CASCADE
);

-- What a duel paid: +stake for the winner, -stake for the loser. Append-only like
-- ticket_plays; a player's score is the sum of both tables.
CREATE TABLE duel_results (
  duel_id uuid NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta   integer NOT NULL CHECK (delta <> 0),
  PRIMARY KEY (duel_id, user_id)
);

CREATE INDEX duel_results_user_id_idx ON duel_results (user_id);
