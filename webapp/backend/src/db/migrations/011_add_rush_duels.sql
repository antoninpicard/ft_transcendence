-- Rush duels: both players have 30 seconds to open as many tickets as they can (table
-- duel_tickets); the higher total wins the stake, chosen by the challenger and agreed by
-- accepting. A finished duel with no winner_id is a draw: nothing is paid.
-- The duels of migration 010 are races: the new column defaults to 'race'.
ALTER TABLE duels ADD COLUMN mode text NOT NULL DEFAULT 'race' CHECK (mode IN ('race', 'rush'));

-- A rush has no shared ticket and no shared sequence
ALTER TABLE duels ALTER COLUMN ticket DROP NOT NULL;
ALTER TABLE duels ADD CONSTRAINT duels_mode_ticket_check CHECK ((mode = 'race') = (ticket IS NOT NULL));

-- 010 required a sequence on every started duel, with an unnamed constraint: find it by its
-- definition, and replace it with one that leaves rushes out
DO $$
DECLARE
  name text;
BEGIN
  SELECT conname INTO name
    FROM pg_constraint
   WHERE conrelid = 'duels'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%sequence IS NOT NULL%';
  IF name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE duels DROP CONSTRAINT %I', name);
  END IF;
END
$$;
ALTER TABLE duels ADD CONSTRAINT duels_race_sequence_check
  CHECK (mode = 'rush' OR status IN ('pending', 'declined', 'cancelled', 'expired') OR sequence IS NOT NULL);

-- The tickets of a rush, like ticket_plays but scored inside the duel only: they never count
-- on the leaderboard. One ticket in progress per player and duel; buying another replaces it.
CREATE TABLE duel_tickets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  duel_id     uuid NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket      text NOT NULL,
  points      integer NOT NULL CHECK (points > 0),
  sequence    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revealed_at timestamptz
);

CREATE INDEX duel_tickets_duel_id_idx ON duel_tickets (duel_id);
CREATE UNIQUE INDEX duel_tickets_one_pending_idx ON duel_tickets (duel_id, user_id) WHERE revealed_at IS NULL;
