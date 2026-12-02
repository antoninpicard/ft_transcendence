import { env } from './config/env.js';
import { createApp } from './app.js';
import { attachBadgeSocket } from './realtime/badgeSocket.js';
import { attachGameSocket } from './realtime/gameSocket.js';
import { checkConnection, closePool } from './db/pool.js';

try {
  await checkConnection();
  console.log('Connexion à la base établie.');
} catch (err) {
  console.error('Impossible de joindre la base de données :', err.message);
  console.error('La base est-elle démarrée ? `npm run db:up`');
  process.exit(1);
}

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`API à l'écoute sur http://localhost:${server.address().port} (${env.NODE_ENV})`);
});

const badgeSocket = attachBadgeSocket(server, app.locals.badgeActions);
const gameSocket = attachGameSocket(server, app.locals.gameHub);

// Closes the invites nobody answered and the duels nobody won in time
const DUEL_SWEEP_MS = 2_000;
const duelSweep = setInterval(() => {
  app.locals.duelNotifier.sweep().catch((err) => console.error('Nettoyage des duels :', err));
}, DUEL_SWEEP_MS);
duelSweep.unref();

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n${signal} reçu, arrêt du serveur...`);

    for (const client of badgeSocket.clients) client.terminate();
    badgeSocket.close();
    clearInterval(duelSweep);
    app.locals.duelNotifier.close();
    app.locals.gameHub.close();
    for (const client of gameSocket.clients) client.terminate();
    gameSocket.close();
    server.close(async (err) => {
      if (err) console.error('Erreur à la fermeture du serveur :', err);
      try {
        await closePool();
      } catch (poolErr) {
        console.error('Erreur à la fermeture du pool :', poolErr);
        process.exit(1);
      }
      process.exit(err ? 1 : 0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
