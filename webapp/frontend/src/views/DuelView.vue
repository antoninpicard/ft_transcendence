<template>
  <div class="game-page scratch-page duel-page">
    <div class="game-shell">
      <div class="duel-layout">
        <aside class="game-panel duel-sidebar">
          <section class="duel-challenge">
            <h2 class="panel-heading">⚔️ Défier un ami</h2>
            <p v-if="!friends.length" class="duel-hint">Ajoutez des amis pour les défier : <RouterLink to="/home#amis">trouver un joueur</RouterLink>.</p>
            <form v-else @submit.prevent="sendChallenge">
              <label>Ami
                <select v-model="challengeFriend" required>
                  <option v-for="friend in friends" :key="friend.user.id" :value="friend.user.id">{{ friend.user.username }}</option>
                </select>
              </label>
              <fieldset class="duel-modes">
                <legend>Mode</legend>
                <label><input v-model="challengeMode" type="radio" value="race"> Course <small>le premier qui ouvre le ticket</small></label>
                <label><input v-model="challengeMode" type="radio" value="rush"> Rush {{ rushSeconds }} s <small>le plus de points</small></label>
              </fieldset>
              <label v-if="challengeMode === 'race'">Ticket
                <select v-model="challengeTicket" required>
                  <option v-for="ticket in catalog" :key="ticket.id" :value="ticket.id" :disabled="ticket.points > duel.score.value">
                    {{ ticket.name }} — mise {{ ticket.points }} pts
                  </option>
                </select>
              </label>
              <template v-else>
                <label>Mise
                  <select v-model="challengeStakeChoice">
                    <option v-for="stake in rushConfig.stakes" :key="stake" :value="stake" :disabled="stake > duel.score.value">{{ stake }} pts</option>
                    <option value="other">Autre montant…</option>
                  </select>
                </label>
                <label v-if="challengeStakeChoice === 'other'">Montant
                  <input v-model.number="challengeStakeOther" type="number" :min="rushConfig.minStake" :max="Math.min(rushConfig.maxStake, duel.score.value)" step="1" required>
                </label>
              </template>
              <button type="submit" :disabled="!canChallenge">Envoyer le défi</button>
              <p class="duel-hint">Votre solde : {{ duel.score.value }} pts. Le gagnant prend la mise du perdant.</p>
            </form>
            <p v-if="duel.notice.value" class="game-error" role="alert">{{ duel.notice.value }}</p>
          </section>
        </aside>

        <section class="game-center scratch-center duel-center">
          <div v-for="invite in duel.invites.value" :key="invite.id" class="duel-banner" role="status">
            <span>⚔️ <strong>{{ invite.challenger.username }}</strong> vous défie {{ duelLabel(invite) }} — mise {{ invite.stake }} pts</span>
            <span class="duel-actions">
              <button type="button" :disabled="duel.busy.value || duel.score.value < invite.stake" @click="duel.accept(invite.id)">Accepter</button>
              <button type="button" class="secondary-button" @click="duel.cancel(invite.id)">Refuser</button>
            </span>
          </div>
          <div v-if="duel.state.value === 'waiting'" class="duel-banner" role="status">
            <span>⏳ En attente de <strong>{{ duel.opponent.value?.username }}</strong> — mise {{ duel.duel.value.stake }} pts</span>
            <button type="button" class="secondary-button" @click="duel.cancel(duel.duel.value.id)">Annuler</button>
          </div>

          <template v-if="inDuel && duel.mode.value === 'rush'">
            <h2 class="game-title">Rush contre {{ duel.opponent.value?.username }}</h2>
            <p class="duel-stake">mise {{ duel.duel.value.stake }} pts · {{ rushSeconds }} s pour ouvrir un maximum de tickets · le plus gros total gagne</p>
            <div class="rush-board" aria-live="polite">
              <div class="rush-score"><span>Vous</span><strong>{{ duel.myPoints.value }}</strong></div>
              <div class="rush-timer" :class="{ 'is-urgent': rushUrgent }">
                <template v-if="duel.state.value === 'countdown'">{{ duel.countdown.value || 'Go !' }}</template>
                <template v-else-if="duel.state.value === 'rushing'">{{ (duel.rushRemainingMs.value / 1000).toFixed(1) }} s</template>
                <template v-else>Fin</template>
              </div>
              <div class="rush-score"><span>{{ duel.opponent.value?.username }}</span><strong>{{ duel.opponentPoints.value }}</strong></div>
            </div>

            <template v-if="duel.state.value === 'rushing'">
              <div class="rush-picker" role="radiogroup" aria-label="Ticket à gratter">
                <button
                  v-for="(ticket, index) in catalog"
                  :key="ticket.id"
                  type="button"
                  role="radio"
                  :aria-checked="duel.rushTicket.value === ticket.id"
                  :class="{ 'is-selected': duel.rushTicket.value === ticket.id }"
                  @click="duel.chooseRushTicket(ticket.id)"
                ><kbd>{{ index + 1 }}</kbd> {{ ticket.name }} <small>{{ ticket.points }} pts · {{ ticket.keys }} touches</small></button>
              </div>
              <div class="scratch-stage">
                <ScratchCard
                  v-if="rushCard"
                  :image="imageOf(rushCard)"
                  :name="rushCard.name"
                  :progress="duel.progress.value"
                />
              </div>
            </template>

            <div class="qte-panel" aria-live="polite">
              <template v-if="duel.state.value === 'rushing'">
                <p v-if="duel.rushOver.value" class="qte-instruction">Temps écoulé ! Calcul du résultat…</p>
                <template v-else-if="duel.rushPlay.value">
                  <QteKeys :sequence="duel.sequence.value" :step="duel.step.value" />
                  <p class="qte-feedback" :class="{ 'has-error': duel.mistake.value }">{{ duelFeedback }}</p>
                </template>
                <p v-else class="qte-instruction">Ticket suivant…</p>
              </template>
              <template v-else-if="duel.state.value === 'result'">
                <p class="duel-result" :class="resultClass">{{ resultText }}</p>
                <button type="button" @click="duel.dismiss()">Retour au jeu</button>
              </template>
            </div>
          </template>

          <template v-else-if="inDuel && duelTicket">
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
                <p class="duel-result" :class="resultClass">{{ resultText }}</p>
                <button type="button" @click="duel.dismiss()">Retour au jeu</button>
              </template>
              <template v-else-if="duel.state.value === 'error'">
                <p class="game-error" role="alert">{{ duel.error.value }}</p>
                <button type="button" @click="duel.retry()">Réessayer</button>
              </template>
            </div>
          </template>

          <div v-else class="duel-idle">
            <h2 class="game-title">Duels</h2>
            <p>Défie un ami et gagne sa mise. Deux modes :</p>
            <ul>
              <li><strong>Course</strong> — vous grattez le même ticket : le premier qui l'ouvre gagne. La mise est celle du ticket.</li>
              <li><strong>Rush {{ rushSeconds }} s</strong> — ouvrez un maximum de tickets avant la fin du temps : le plus gros total gagne. Vous choisissez la mise ensemble.</li>
            </ul>
            <p class="duel-hint">Reste sur cette page pendant un duel : la quitter plus de 10 secondes compte comme un abandon.</p>
          </div>
        </section>
      </div>
      <p class="sample-note">Points fictifs — aucun paiement n'est activé.</p>
    </div>
  </div>
</template>

<script setup>
// The duels page: invites, the challenge form and the duel being played. The duel state
// machine lives in useDuel; the server runs the duel (routes /api/game/duels, socket /ws/game).
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import '../game.css';
import { request } from '../api.js';
import { useDuel } from '../game/useDuel.js';
import { imageOf } from '../game/tickets.js';
import ScratchCard from '../components/ScratchCard.vue';
import QteKeys from '../components/QteKeys.vue';

const catalog = ref([]);
const duel = useDuel();

// While a duel is on screen, the keys go to it
const DUEL_SCREENS = ['countdown', 'playing', 'revealing', 'rushing', 'result', 'error'];
const inDuel = computed(() => DUEL_SCREENS.includes(duel.state.value));
const findTicket = (id) => catalog.value.find((ticket) => ticket.id === id);
const ticketName = (id) => findTicket(id)?.name ?? id;
const duelTicket = computed(() => duel.duel.value && findTicket(duel.duel.value.ticket));
const signed = (delta) => (delta > 0 ? '+' + delta : delta < 0 ? '−' + Math.abs(delta) : '0');

// Rush settings come with the catalog (GET /api/game/catalog)
const rushConfig = ref({ rushMs: 30_000, stakes: [50, 100, 200, 500], minStake: 10, maxStake: 100_000 });
const rushSeconds = computed(() => Math.round(rushConfig.value.rushMs / 1000));
const rushUrgent = computed(() => duel.state.value === 'rushing' && duel.rushRemainingMs.value < 5000);
const rushCard = computed(() => findTicket(duel.rushPlay.value?.ticket ?? duel.rushTicket.value));
const duelLabel = (invite) => (invite.mode === 'rush' ? 'en rush ' + rushSeconds.value + ' s' : 'sur ' + ticketName(invite.ticket));

const duelFeedback = computed(() => {
  if (duel.mistake.value) return 'Raté ! Recommence la séquence.';
  return duel.step.value + ' / ' + duel.sequence.value.length + ' touches';
});

const resultClass = computed(() => {
  const { won, draw } = duel.result.value;
  return draw ? 'is-draw' : won ? 'is-won' : 'is-lost';
});

const resultText = computed(() => {
  const { mode, won, draw, delta, forfeit, durationMs, opponent, myPoints, opponentPoints } = duel.result.value;
  const name = opponent?.username ?? 'votre adversaire';
  if (mode === 'rush' && !forfeit) {
    const totals = myPoints + ' à ' + opponentPoints;
    if (draw) return 'Égalité ' + totals + ' : aucun point ne bouge.';
    return (won ? 'Victoire ' + totals + ' ! ' : 'Défaite ' + totals + ' : ') + signed(delta) + ' pts';
  }
  const time = durationMs != null && !forfeit ? ' en ' + (durationMs / 1000).toFixed(2) + ' s' : '';
  if (won) return (forfeit ? 'Victoire par abandon de ' + name : 'Victoire' + time) + ' ! ' + signed(delta) + ' pts';
  return (forfeit ? 'Défaite par abandon' : name + ' a été plus rapide' + time) + ' : ' + signed(delta) + ' pts';
});

const friends = ref([]);
const challengeFriend = ref('');
const challengeTicket = ref('');
const challengeMode = ref('race');
const challengeStakeChoice = ref(100);
const challengeStakeOther = ref(1000);
const challengeStake = computed(() => (challengeStakeChoice.value === 'other' ? challengeStakeOther.value : challengeStakeChoice.value));

const canChallenge = computed(() => {
  if (duel.busy.value || !challengeFriend.value) return false;
  if (challengeMode.value === 'race') return Boolean(challengeTicket.value);
  const stake = challengeStake.value;
  const { minStake, maxStake } = rushConfig.value;
  return Number.isInteger(stake) && stake >= minStake && stake <= maxStake && stake <= duel.score.value;
});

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
  if (!canChallenge.value) return;
  const choice = challengeMode.value === 'race'
    ? { mode: 'race', ticket: challengeTicket.value }
    : { mode: 'rush', stake: challengeStake.value };
  duel.challenge(challengeFriend.value, choice);
}

async function loadCatalog() {
  const response = await request('GET', '/api/game/catalog');
  if (!response.ok) return;
  catalog.value = response.data.items;
  duel.setCatalog(response.data.keys, response.data.items);
  if (response.data.duels) rushConfig.value = response.data.duels;
  if (catalog.value.length) challengeTicket.value = catalog.value[0].id;
}

function handleKeydown(event) {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (inDuel.value && duel.press(event.key.toUpperCase())) event.preventDefault();
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  loadCatalog();
  loadFriends();
  duel.start();
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  duel.stop();
});
</script>

<style scoped>
.duel-layout {
  display: grid;
  grid-template-columns: minmax(250px, 300px) minmax(320px, 1fr);
  align-items: start;
  gap: 20px;
}
.duel-sidebar .panel-heading {
  margin-top: 0;
}
.duel-idle {
  max-width: 560px;
  margin: 0 auto;
  color: var(--text-soft);
}
.duel-idle ul {
  display: grid;
  gap: 8px;
  padding-left: 20px;
}
.duel-idle strong {
  color: var(--text);
}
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
.duel-result.is-draw { color: var(--text); }
.rush-board {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  margin: 14px auto 0;
  max-width: 460px;
}
.rush-score {
  display: grid;
  justify-items: center;
  gap: 2px;
  color: var(--text-soft);
  font-size: .85rem;
  overflow-wrap: anywhere;
}
.rush-score strong {
  color: var(--text);
  font-size: 2rem;
  line-height: 1;
}
.rush-timer {
  min-width: 92px;
  color: var(--accent-strong);
  font-size: 1.6rem;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.rush-timer.is-urgent { color: var(--danger); }
.rush-picker {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 14px 0 0;
}
.rush-picker button {
  min-height: 38px;
  margin: 0;
  padding: 6px 12px;
  font-size: .85rem;
}
.rush-picker button small { opacity: .85; }
.rush-picker button:not(.is-selected) {
  background: var(--secondary);
  border-color: var(--secondary-border);
  box-shadow: 0 3px 0 var(--secondary-border);
  color: var(--on-secondary);
}
.rush-picker kbd {
  margin-right: 4px;
  padding: 0 5px;
  border: 1px solid currentColor;
  border-radius: 4px;
  font: inherit;
  font-size: .8em;
}
.duel-modes {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
}
.duel-modes legend {
  margin-bottom: 4px;
  color: var(--text-soft);
  font-size: .85rem;
}
.duel-modes label {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--text);
}
.duel-modes input {
  width: auto;
  min-height: 0;
}
.duel-modes small {
  color: var(--text-soft);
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
@media (max-width: 820px) {
  .duel-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .duel-center {
    order: -1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .duel-meter span { transition: none; }
}
</style>
