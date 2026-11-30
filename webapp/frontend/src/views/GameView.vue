<template>
  <div class="game-page scratch-page">
    <div class="game-shell">
      <div class="game-layout">
        <aside class="game-panel leaderboard">
          <h2 class="panel-heading">🏆 Classement</h2>
          <p class="leaderboard-kicker">Les plus chanceux du club</p>
          <div v-for="player in leaderboardRows" :key="player.key" class="leader-row" :class="{ 'player-row': player.current }">
            <span class="leader-rank">{{ player.rank }}</span><strong>{{ player.name }}</strong><span class="leader-score">{{ player.score }}</span>
          </div>
          <p v-if="leaderboard.error.value" class="game-error" role="alert">{{ leaderboard.error.value }}</p>
        </aside>

        <section class="game-center scratch-center">
          <div v-for="invite in duel.invites.value" :key="invite.id" class="duel-banner" role="status">
            <span>⚔️ <strong>{{ invite.challenger.username }}</strong> vous défie sur {{ ticketName(invite.ticket) }} — mise {{ invite.stake }} pts</span>
            <span class="duel-actions">
              <button type="button" :disabled="duel.busy.value || duel.score.value < invite.stake" @click="duel.accept(invite.id)">Accepter</button>
              <button type="button" class="secondary-button" @click="duel.cancel(invite.id)">Refuser</button>
            </span>
          </div>
          <div v-if="duel.state.value === 'waiting'" class="duel-banner" role="status">
            <span>⏳ En attente de <strong>{{ duel.opponent.value?.username }}</strong> — mise {{ duel.duel.value.stake }} pts</span>
            <button type="button" class="secondary-button" @click="duel.cancel(duel.duel.value.id)">Annuler</button>
          </div>

          <template v-if="inDuel && duelTicket">
            <h2 class="game-title">Duel contre {{ duel.opponent.value?.username }}</h2>
            <p class="duel-stake">{{ duelTicket.name }} · mise {{ duel.duel.value.stake }} pts · le premier qui ouvre son ticket gagne</p>
            <div class="scratch-stage duel-stage">
              <div class="duel-side">
                <span class="duel-name">Vous</span>
                <ScratchCard
                  :image="imageOf(duelTicket)"
                  :name="duelTicket.name"
                  :progress="duel.progress.value"
                  :revealed="duel.state.value === 'result'"
                  :prize="duel.result.value ? signed(duel.result.value.delta) : ''"
                />
              </div>
              <div class="duel-side">
                <span class="duel-name">{{ duel.opponent.value?.username }}</span>
                <ScratchCard
                  small
                  :image="imageOf(duelTicket)"
                  :name="duelTicket.name"
                  :progress="duel.opponentProgress.value"
                  :revealed="duel.state.value === 'result'"
                  :prize="duel.result.value ? signed(-duel.result.value.delta) : ''"
                />
                <div class="duel-meter" role="progressbar" :aria-valuenow="duel.opponentProgress.value" aria-valuemin="0" aria-valuemax="100" :aria-label="'Progression de ' + duel.opponent.value?.username">
                  <span :style="{ width: duel.opponentProgress.value + '%' }"></span>
                </div>
              </div>
            </div>

            <div class="qte-panel" aria-live="polite">
              <p v-if="duel.state.value === 'countdown'" class="duel-countdown">{{ duel.countdown.value || 'Go !' }}</p>
              <template v-else-if="duel.state.value === 'playing'">
                <p class="qte-instruction">Qte2Fou</p>
                <QteKeys :sequence="duel.sequence.value" :step="duel.step.value" />
                <p class="qte-feedback" :class="{ 'has-error': duel.mistake.value }">{{ duelFeedback }}</p>
              </template>
              <p v-else-if="duel.state.value === 'revealing'" class="qte-instruction">Ouverture du ticket…</p>
              <template v-else-if="duel.state.value === 'result'">
                <p class="duel-result" :class="duel.result.value.won ? 'is-won' : 'is-lost'">{{ resultText }}</p>
                <button type="button" @click="duel.dismiss()">Retour au jeu</button>
              </template>
              <template v-else-if="duel.state.value === 'error'">
                <p class="game-error" role="alert">{{ duel.error.value }}</p>
                <button type="button" @click="duel.retry()">Réessayer</button>
              </template>
            </div>
          </template>

          <template v-else-if="game.ticket.value">
            <h2 class="game-title">{{ game.ticket.value.name }}</h2>
            <div class="scratch-stage">
              <ScratchCard
                :image="imageOf(game.ticket.value)"
                :name="game.ticket.value.name"
                :progress="game.progress.value"
                :revealed="game.state.value === 'revealed'"
                :prize="game.points.value ?? ''"
              />
            </div>

            <div class="qte-panel" aria-live="polite">
              <template v-if="game.state.value === 'starting' || game.state.value === 'scratching'">
                <p class="qte-instruction">Qte2Fou</p>
                <QteKeys :sequence="game.sequence.value" :step="game.step.value" />
                <p class="qte-feedback" :class="{ 'has-error': game.mistake.value }">{{ feedback }}</p>
              </template>
              <p v-else-if="game.state.value === 'revealing'" class="qte-instruction">Ouverture du ticket…</p>
              <button v-else-if="game.state.value === 'revealed'" type="button" @click="game.start(game.ticket.value)">Rejouer <kbd>Entrée</kbd></button>
              <template v-else-if="game.state.value === 'error'">
                <p class="game-error" role="alert">{{ game.error.value }}</p>
                <button type="button" @click="game.retry()">Réessayer</button>
              </template>
            </div>
          </template>
          <p v-else-if="catalogError" class="game-error" role="alert">{{ catalogError }}</p>
          <p v-else class="qte-instruction">Chargement des tickets…</p>
        </section>

        <aside class="game-panel game-picker">
          <h2 class="panel-heading">🎟 Choisir un jeu</h2>
          <section v-for="group in ticketGroups" :key="group.price" class="ticket-level">
            <h3>{{ group.price }} <span>{{ group.level }}</span></h3>
            <a
              v-for="ticket in group.tickets"
              :key="ticket.id"
              href="#"
              :class="{ 'is-selected': game.ticket.value?.id === ticket.id }"
              @click.prevent="game.start(ticket)"
            >
              <img class="mini-ticket-art" :src="imageOf(ticket)" :alt="'Aperçu ' + ticket.name">
              <span><strong>{{ ticket.name }}</strong><small>{{ ticket.points }} points à gagner</small></span>
            </a>
          </section>

          <section class="duel-challenge">
            <h2 class="panel-heading">⚔️ Défier un ami</h2>
            <p v-if="!friends.length" class="duel-hint">Ajoutez des amis pour les défier : <RouterLink to="/home#amis">trouver un joueur</RouterLink>.</p>
            <form v-else @submit.prevent="sendChallenge">
              <label>Ami
                <select v-model="challengeFriend" required>
                  <option v-for="friend in friends" :key="friend.user.id" :value="friend.user.id">{{ friend.user.username }}</option>
                </select>
              </label>
              <label>Ticket
                <select v-model="challengeTicket" required>
                  <option v-for="ticket in catalog" :key="ticket.id" :value="ticket.id" :disabled="ticket.points > duel.score.value">
                    {{ ticket.name }} — mise {{ ticket.points }} pts
                  </option>
                </select>
              </label>
              <button type="submit" :disabled="duel.busy.value || !challengeFriend || !challengeTicket">Envoyer le défi</button>
              <p class="duel-hint">Votre solde : {{ duel.score.value }} pts. Le gagnant prend la mise du perdant.</p>
            </form>
            <p v-if="duel.notice.value" class="game-error" role="alert">{{ duel.notice.value }}</p>
          </section>
        </aside>
      </div>
      <p class="sample-note">Points fictifs — aucun paiement n'est activé.</p>
    </div>
  </div>
</template>

<script setup>
// This view only displays the game: the tickets come from the API (GET /api/game/catalog),
// the ticket state machine lives in useScratchTicket, the duels in useDuel, the scoreboard
// in useLeaderboard.
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import '../game.css';
import { request } from '../api.js';
import { currentUser } from '../session.js';
import { useScratchTicket } from '../game/useScratchTicket.js';
import { useLeaderboard } from '../game/useLeaderboard.js';
import { useDuel } from '../game/useDuel.js';
import ScratchCard from '../components/ScratchCard.vue';
import QteKeys from '../components/QteKeys.vue';
import ticket1 from '../assets/tickets/ticket_1.JPG';
import ticket2 from '../assets/tickets/ticket_2.JPG';
import ticket3 from '../assets/tickets/ticket_3.JPG';

// The images are the only ticket data kept in the front
const IMAGES = { 'etoile-filante': ticket1, 'diamant-rouge': ticket2, royale: ticket3 };
const imageOf = (ticket) => IMAGES[ticket.id] ?? ticket1;

const catalog = ref([]);
const catalogError = ref('');
const leaderboard = useLeaderboard();
const game = useScratchTicket({ onRevealed: leaderboard.set });
const duel = useDuel({ onRevealed: leaderboard.set, onFinished: leaderboard.load });

// While a duel is on screen, the keys go to the duel and the solo ticket waits
const DUEL_SCREENS = ['countdown', 'playing', 'revealing', 'result', 'error'];
const inDuel = computed(() => DUEL_SCREENS.includes(duel.state.value));
const findTicket = (id) => catalog.value.find((ticket) => ticket.id === id);
const ticketName = (id) => findTicket(id)?.name ?? id;
const duelTicket = computed(() => duel.duel.value && findTicket(duel.duel.value.ticket));
const signed = (delta) => (delta > 0 ? '+' + delta : '−' + Math.abs(delta));

const duelFeedback = computed(() => {
  if (duel.mistake.value) return 'Raté ! Recommence la séquence.';
  return duel.step.value + ' / ' + duel.sequence.value.length + ' touches';
});

const resultText = computed(() => {
  const { won, delta, forfeit, durationMs, opponent } = duel.result.value;
  const name = opponent?.username ?? 'votre adversaire';
  const time = durationMs != null && !forfeit ? ' en ' + (durationMs / 1000).toFixed(2) + ' s' : '';
  if (won) return (forfeit ? 'Victoire par abandon de ' + name : 'Victoire' + time) + ' ! ' + signed(delta) + ' pts';
  return (forfeit ? 'Défaite par abandon' : name + ' a été plus rapide' + time) + ' : ' + signed(delta) + ' pts';
});

const friends = ref([]);
const challengeFriend = ref('');
const challengeTicket = ref('');

// "Défier" in the friends panel opens this page with ?adversaire=<id>
const route = useRoute();

async function loadFriends() {
  const response = await request('GET', '/api/friends');
  if (!response.ok) return;
  friends.value = response.data.items;
  const wanted = friends.value.find((friend) => friend.user.id === route.query.adversaire);
  if (wanted) challengeFriend.value = wanted.user.id;
  else if (!challengeFriend.value && friends.value.length) challengeFriend.value = friends.value[0].user.id;
}

function sendChallenge() {
  duel.challenge(challengeFriend.value, challengeTicket.value);
}

async function loadCatalog() {
  const response = await request('GET', '/api/game/catalog');
  if (!response.ok) {
    catalogError.value = response.error || 'Tickets indisponibles.';
    return;
  }
  catalog.value = response.data.items;
  game.setKeys(response.data.keys);
  duel.setKeys(response.data.keys);
  if (catalog.value.length) challengeTicket.value = catalog.value[0].id;
  // Start with the most expensive ticket, as before
  if (catalog.value.length) game.start(catalog.value[catalog.value.length - 1]);
}

// Tickets grouped by price, in catalog order
const ticketGroups = computed(() => {
  const groups = [];
  for (const ticket of catalog.value) {
    let group = groups.find((g) => g.price === ticket.price);
    if (!group) groups.push(group = { price: ticket.price, level: ticket.level, tickets: [] });
    group.tickets.push(ticket);
  }
  return groups;
});

const feedback = computed(() => {
  if (game.state.value === 'starting') return 'Préparation du ticket…';
  if (game.mistake.value) return 'Raté ! Recommence la séquence.';
  return game.step.value + ' / ' + game.sequence.value.length + ' touches';
});

function handleKeydown(event) {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (event.key === 'Enter') return handleEnter(event);
  const key = event.key.toUpperCase();
  if (inDuel.value ? duel.press(key) : game.press(key)) event.preventDefault();
}

// Enter replays the same ticket once it is revealed, so the hands stay on the keyboard.
// On a focused button or link, Enter keeps its own meaning (it clicks it).
function handleEnter(event) {
  if (event.target instanceof HTMLElement && event.target.closest('button, a')) return;
  if (inDuel.value || game.state.value !== 'revealed') return;
  event.preventDefault();
  game.start(game.ticket.value);
}

const MEDALS = ['🥇', '🥈', '🥉'];
const rankLabel = (rank) => (rank === null ? '—' : MEDALS[rank - 1] ?? String(rank));

const leaderboardRows = computed(() => {
  const myId = currentUser.value?.id;
  const { top, me } = leaderboard.board.value;
  const rows = top.map((entry) => ({
    key: entry.user.id,
    rank: rankLabel(entry.rank),
    name: entry.user.id === myId ? entry.user.username + ' (vous)' : entry.user.username,
    score: entry.score + ' pts',
    current: entry.user.id === myId,
  }));
  if (!rows.some((row) => row.current)) {
    rows.push({ key: 'me', rank: rankLabel(me.rank), name: 'vous', score: me.score + ' pts', current: true });
  }
  return rows;
});

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  loadCatalog();
  loadFriends();
  leaderboard.startPolling();
  duel.start();
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  leaderboard.stopPolling();
  duel.stop();
});
</script>

<style scoped>
.mini-ticket-art {
  display: block;
  width: 58px;
  height: 42px;
  flex: 0 0 58px;
  object-fit: cover;
  border-radius: 5px;
}
.qte-panel {
  margin: 18px auto 8px;
  text-align: center;
}
.qte-instruction {
  margin: 0 0 10px;
  color: var(--text);
  font-weight: 700;
}
.qte-feedback {
  margin: 12px 0 0;
  color: var(--success-text);
  font-size: .9rem;
  font-weight: 700;
}
.qte-feedback.has-error {
  color: var(--danger);
}
.game-error {
  margin: 10px 0 0;
  color: var(--danger);
  font-size: .85rem;
  font-weight: 700;
}
.qte-panel kbd {
  margin-left: 6px;
  padding: 1px 6px;
  border: 1px solid currentColor;
  border-radius: 4px;
  font: inherit;
  font-size: .75em;
  opacity: .85;
}
.ticket-level a.is-selected { border-color: var(--accent-strong); background: var(--surface-soft); }
.duel-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0 0 14px;
  padding: 10px 14px;
  border: 1px solid var(--accent-strong);
  border-radius: 10px;
  background: var(--surface-highlight);
  color: var(--text);
  font-size: .9rem;
}
.duel-actions {
  display: flex;
  gap: 8px;
}
.duel-stake {
  margin: -6px 0 0;
  color: var(--text-soft);
  font-size: .85rem;
  text-align: center;
}
.duel-stage {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: center;
  gap: 24px;
}
.duel-side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.duel-side:first-child {
  flex: 1 1 260px;
  max-width: 330px;
}
.duel-name {
  color: var(--text);
  font-weight: 700;
}
.duel-meter {
  width: 160px;
  height: 8px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: var(--surface-soft);
}
.duel-meter span {
  display: block;
  height: 100%;
  background: var(--accent-strong);
  transition: width .12s ease-out;
}
.duel-countdown {
  margin: 0;
  color: var(--accent-strong);
  font-size: 3rem;
  font-weight: 900;
  line-height: 1;
}
.duel-result {
  margin: 0 0 12px;
  font-size: 1.15rem;
  font-weight: 900;
}
.duel-result.is-won { color: var(--success-text); }
.duel-result.is-lost { color: var(--danger); }
.duel-challenge {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
}
.duel-challenge form {
  display: grid;
  gap: 10px;
}
.duel-challenge label {
  display: grid;
  gap: 4px;
  color: var(--text-soft);
  font-size: .85rem;
}
.duel-hint {
  margin: 0;
  color: var(--text-soft);
  font-size: .8rem;
}
@media (prefers-reduced-motion: reduce) {
  .duel-meter span { transition: none; }
}
</style>
