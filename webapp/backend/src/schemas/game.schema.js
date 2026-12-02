import { z } from 'zod';
import { MAX_RUSH_STAKE, MIN_RUSH_STAKE } from '../services/duelRules.js';

// The only definition of the scratch tickets: the front renders this catalog
// (GET /api/game/catalog) and the server pays from it. Only the images live in the front.
export const TICKETS = Object.freeze([
  { id: 'etoile-filante', name: 'Étoile Filante', level: 'Débutant', keys: 4, points: 10 },
  { id: 'diamant-rouge', name: 'Diamant Rouge', level: 'Classique', keys: 7, points: 25 },
  { id: 'royale', name: 'Royale', level: 'Chaperonné', keys: 10, points: 50 },
  { id: 'eclipse-solaire', name: 'Éclipse Solaire', level: 'Expert', keys: 13, points: 75 },
  { id: 'legende-astrale', name: 'Légende Astrale', level: 'Légendaire', keys: 16, points: 100 },
]);

// Keys a sequence is drawn from (home row of the keyboard)
export const QTE_KEYS = Object.freeze(['A', 'S', 'D', 'F', 'J', 'K', 'L']);

export const LEADERBOARD_SIZE = 5;

export const ticketBody = z.object({
  ticket: z.enum(TICKETS.map((t) => t.id)),
});

export const ticketIdParams = z.object({ id: z.uuid().toLowerCase() });

export const revealBody = z.object({
  keys: z
    .string()
    .toUpperCase()
    .regex(new RegExp(`^[${QTE_KEYS.join('')}]{1,32}$`)),
});

// race (the default, for the clients written before the rush): the stake is the ticket's points;
// rush: the challenger chooses the stake
export const duelBody = z.preprocess(
  (body) => (body && typeof body === 'object' && !('mode' in body) ? { ...body, mode: 'race' } : body),
  z.discriminatedUnion('mode', [
    z.object({
      mode: z.literal('race'),
      opponentId: z.uuid().toLowerCase(),
      ticket: z.enum(TICKETS.map((t) => t.id)),
    }),
    z.object({
      mode: z.literal('rush'),
      opponentId: z.uuid().toLowerCase(),
      stake: z.number().int().min(MIN_RUSH_STAKE).max(MAX_RUSH_STAKE),
    }),
  ]),
);

export const rushTicketParams = z.object({
  id: z.uuid().toLowerCase(),
  ticketId: z.uuid().toLowerCase(),
});

export const duelIdParams = ticketIdParams;
