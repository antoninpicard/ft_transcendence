import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { methodNotAllowed } from '../middlewares/methodNotAllowed.js';
import { requireAuth } from '../middlewares/requireAuth.js';
import { requireSession } from '../middlewares/requireSession.js';
import {
  duelBody,
  duelIdParams,
  revealBody,
  rushTicketParams,
  ticketBody,
  ticketIdParams,
} from '../schemas/game.schema.js';
import * as controller from '../controllers/game.controller.js';
import * as duels from '../controllers/duels.controller.js';

export const gameRouter = Router();

gameRouter.get('/catalog', requireAuth, controller.catalog);
gameRouter.all('/catalog', methodNotAllowed('GET'));

gameRouter.get('/leaderboard', requireAuth, controller.leaderboard);
gameRouter.all('/leaderboard', methodNotAllowed('GET'));

// Playing is session only: the game is played in the browser, not by API key scripts
gameRouter.post(
  '/tickets',
  requireAuth,
  requireSession,
  validate({ body: ticketBody }),
  controller.startTicket,
);
gameRouter.all('/tickets', methodNotAllowed('POST'));

gameRouter.post(
  '/tickets/:id/reveal',
  requireAuth,
  requireSession,
  validate({ params: ticketIdParams, body: revealBody }),
  controller.revealTicket,
);
gameRouter.all('/tickets/:id/reveal', methodNotAllowed('POST'));

// 1v1 duels between friends, session only like the tickets
const play = [requireAuth, requireSession];

gameRouter.get('/duels/current', ...play, duels.current);
gameRouter.all('/duels/current', methodNotAllowed('GET'));

gameRouter.post('/duels', ...play, validate({ body: duelBody }), duels.create);
gameRouter.all('/duels', methodNotAllowed('POST'));

for (const [action, handler] of [
  ['accept', duels.accept],
  ['cancel', duels.cancel],
]) {
  gameRouter.post(`/duels/:id/${action}`, ...play, validate({ params: duelIdParams }), handler);
  gameRouter.all(`/duels/:id/${action}`, methodNotAllowed('POST'));
}

gameRouter.post(
  '/duels/:id/reveal',
  ...play,
  validate({ params: duelIdParams, body: revealBody }),
  duels.reveal,
);
gameRouter.all('/duels/:id/reveal', methodNotAllowed('POST'));

// Rush: the tickets of a duel, bought and revealed during its 30 seconds
gameRouter.post(
  '/duels/:id/tickets',
  ...play,
  validate({ params: duelIdParams, body: ticketBody }),
  duels.startRushTicket,
);
gameRouter.all('/duels/:id/tickets', methodNotAllowed('POST'));

gameRouter.post(
  '/duels/:id/tickets/:ticketId/reveal',
  ...play,
  validate({ params: rushTicketParams, body: revealBody }),
  duels.revealRushTicket,
);
gameRouter.all('/duels/:id/tickets/:ticketId/reveal', methodNotAllowed('POST'));
