<template>
  <div class="game-page duel-page">
    <div class="duel-shell">
      <header class="duel-hero">
        <div>
          <p class="duel-eyebrow">1 contre 1</p>
          <h1>Duels</h1>
          <p class="duel-tagline">Défie un ami : le gagnant prend la mise du perdant.</p>
        </div>
        <div class="duel-balance" aria-label="Ton solde">
          <span>Ton solde</span>
          <strong>{{ duel.score.value }}</strong>
          <small>points</small>
        </div>
      </header>

      <p v-if="duel.notice.value" class="duel-notice" role="alert">{{ duel.notice.value }}</p>

      <section v-if="duel.invites.value.length" class="duel-invites" aria-label="Invitations reçues">
        <article v-for="invite in duel.invites.value" :key="invite.id" class="duel-card invite-card">
          <span class="avatar" aria-hidden="true">{{ initial(invite.challenger.username) }}</span>
          <div class="invite-text">
            <strong>{{ invite.challenger.username }} te défie</strong>
            <span>{{ modeLabel(invite) }}</span>
          </div>
          <span class="stake-chip">{{ invite.stake }} pts</span>
          <div class="invite-actions">
            <button type="button" :disabled="duel.busy.value || duel.score.value < invite.stake" @click="duel.accept(invite.id)">Accepter</button>
            <button type="button" class="ghost-button" @click="duel.cancel(invite.id)">Refuser</button>
          </div>
        </article>
      </section>

      <section v-if="duel.state.value === 'waiting'" class="duel-card waiting-card" role="status">
        <span class="pulse" aria-hidden="true"></span>
        <div class="invite-text">
          <strong>En attente de {{ duel.opponent.value?.username }}…</strong>
          <span>{{ modeLabel(duel.duel.value) }} · l'invitation expire après une minute</span>
        </div>
        <span class="stake-chip">{{ duel.duel.value.stake }} pts</span>
        <button type="button" class="ghost-button" @click="duel.cancel(duel.duel.value.id)">Annuler</button>
      </section>

      <section v-if="inDuel" class="duel-card duel-arena scratch-page">
            <template v-if="duel.mode.value === 'rush'">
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
                  <button type="button" class="duel-cta" @click="duel.dismiss()">Nouveau duel</button>
                </template>
              </div>
            </template>

            <template v-else-if="duelTicket">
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
                  <button type="button" class="duel-cta" @click="duel.dismiss()">Nouveau duel</button>
                </template>
                <template v-else-if="duel.state.value === 'error'">
                  <p class="game-error" role="alert">{{ duel.error.value }}</p>
                  <button type="button" @click="duel.retry()">Réessayer</button>
                </template>
              </div>
            </template>
      </section>

      <form v-else-if="!duel.busy.value" class="duel-card duel-builder" @submit.prevent="sendChallenge">
        <div class="builder-step">
          <h2><span class="step-number">1</span> Choisis le mode</h2>
          <div class="option-grid two" role="radiogroup" aria-label="Mode">
            <button
              v-for="option in modeOptions"
              :key="option.id"
              type="button"
              role="radio"
              class="option-card mode-card"
              :class="{ 'is-selected': challengeMode === option.id }"
              :aria-checked="challengeMode === option.id"
              @click="challengeMode = option.id"
            >
              <span class="mode-icon" aria-hidden="true">{{ option.icon }}</span>
              <strong>{{ option.title }}</strong>
              <span>{{ option.text }}</span>
            </button>
          </div>
        </div>

        <div class="builder-step">
          <h2><span class="step-number">2</span> Choisis ton adversaire</h2>
          <p v-if="!friends.length" class="builder-empty">
            Tu n'as pas encore d'amis à défier. <RouterLink to="/home#amis">Trouver un joueur</RouterLink>
          </p>
          <div v-else class="chip-row" role="radiogroup" aria-label="Adversaire">
            <button
              v-for="friend in friends"
              :key="friend.user.id"
              type="button"
              role="radio"
              class="friend-chip"
              :class="{ 'is-selected': challengeFriend === friend.user.id }"
              :aria-checked="challengeFriend === friend.user.id"
              @click="challengeFriend = friend.user.id"
            >
              <span class="avatar small" aria-hidden="true">{{ initial(friend.user.username) }}</span>
              {{ friend.user.username }}
            </button>
          </div>
        </div>

        <div class="builder-step">
          <template v-if="challengeMode === 'race'">
            <h2><span class="step-number">3</span> Choisis le ticket</h2>
            <div class="option-grid three" role="radiogroup" aria-label="Ticket">
              <button
                v-for="ticket in catalog"
                :key="ticket.id"
                type="button"
                role="radio"
                class="option-card ticket-card"
                :class="{ 'is-selected': challengeTicket === ticket.id }"
                :aria-checked="challengeTicket === ticket.id"
                :disabled="ticket.points > duel.score.value"
                @click="challengeTicket = ticket.id"
              >
                <img :src="imageOf(ticket)" alt="">
                <strong>{{ ticket.name }}</strong>
                <span>Mise {{ ticket.points }} pts · {{ ticket.keys }} touches</span>
              </button>
            </div>
          </template>
          <template v-else>
            <h2><span class="step-number">3</span> Choisis la mise</h2>
            <div class="chip-row" role="radiogroup" aria-label="Mise">
              <button
                v-for="stake in rushConfig.stakes"
                :key="stake"
                type="button"
                role="radio"
                class="stake-option"
                :class="{ 'is-selected': challengeStakeChoice === stake }"
                :aria-checked="challengeStakeChoice === stake"
                :disabled="stake > duel.score.value"
                @click="challengeStakeChoice = stake"
              >{{ stake }} pts</button>
              <button
                type="button"
                role="radio"
                class="stake-option"
                :class="{ 'is-selected': challengeStakeChoice === 'other' }"
                :aria-checked="challengeStakeChoice === 'other'"
                :disabled="sliderMax < rushConfig.minStake"
                @click="chooseOtherStake"
              >Autre</button>
            </div>
            <div v-if="challengeStakeChoice === 'other'" class="stake-slider">
              <label for="stake-range">Montant de la mise</label>
              <output for="stake-range" class="stake-value">{{ challengeStakeOther }} <small>pts</small></output>
              <input
                id="stake-range"
                v-model.number="challengeStakeOther"
                type="range"
                :min="rushConfig.minStake"
                :max="sliderMax"
                step="1"
                :style="{ '--fill': sliderFill + '%' }"
                :aria-valuetext="challengeStakeOther + ' points'"
              >
              <div class="stake-bounds" aria-hidden="true">
                <span>{{ rushConfig.minStake }}</span>
                <span>{{ sliderMax }} · tout ton solde</span>
              </div>
            </div>
          </template>
        </div>

        <footer class="builder-footer">
          <p :class="{ 'is-blocked': !canChallenge }">{{ challengeSummary }}</p>
          <button type="submit" class="duel-cta" :disabled="!canChallenge">Lancer le défi</button>
        </footer>
        <p class="builder-note">Reste sur cette page pendant un duel : la quitter plus de 10 secondes compte comme un abandon.</p>
      </form>

      <p class="sample-note">Points fictifs — aucun paiement n'est activé.</p>
    </div>
  </div>
</template>

<script setup>
// The duels page: invites, the challenge form and the duel being played. The duel state
// machine lives in useDuel; the server runs the duel (routes /api/game/duels, socket /ws/game).
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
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
const modeLabel = (view) => (view.mode === 'rush' ? 'Rush ' + rushSeconds.value + ' s' : 'Course · ' + ticketName(view.ticket));
const initial = (name) => (name ?? '?').charAt(0).toUpperCase();

const modeOptions = computed(() => [
  { id: 'race', icon: '⚡', title: 'Course', text: 'Le même ticket pour vous deux : le premier qui l’ouvre gagne.' },
  { id: 'rush', icon: '⏱', title: 'Rush ' + rushSeconds.value + ' s', text: 'Un maximum de tickets avant la fin du temps : le plus gros total gagne.' },
]);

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
const challengeStakeOther = ref(100);

// Custom rush stake: a slider from the smallest stake to the whole balance (or the cap)
const sliderMax = computed(() => Math.min(rushConfig.value.maxStake, duel.score.value));
const sliderFill = computed(() => {
  const { minStake } = rushConfig.value;
  const span = sliderMax.value - minStake;
  return span > 0 ? ((challengeStakeOther.value - minStake) / span) * 100 : 100;
});
const clampStake = (value) => Math.min(sliderMax.value, Math.max(rushConfig.value.minStake, Math.round(value)));

function chooseOtherStake() {
  challengeStakeChoice.value = 'other';
  challengeStakeOther.value = clampStake(challengeStakeOther.value);
}

// The balance can change (a duel paid, a refresh): keep the slider inside it
watch(sliderMax, () => {
  if (challengeStakeChoice.value === 'other') challengeStakeOther.value = clampStake(challengeStakeOther.value);
});
const challengeStake = computed(() => (challengeStakeChoice.value === 'other' ? challengeStakeOther.value : challengeStakeChoice.value));

const canChallenge = computed(() => {
  if (duel.busy.value || !challengeFriend.value) return false;
  if (challengeMode.value === 'race') return Boolean(challengeTicket.value);
  const stake = challengeStake.value;
  const { minStake, maxStake } = rushConfig.value;
  return Number.isInteger(stake) && stake >= minStake && stake <= maxStake && stake <= duel.score.value;
});

// One line under the form: what will be sent, or what is missing
const challengeSummary = computed(() => {
  const friend = friends.value.find((item) => item.user.id === challengeFriend.value)?.user.username;
  if (!friends.value.length) return 'Ajoute un ami pour lancer un duel.';
  if (!friend) return 'Choisis un adversaire.';
  if (challengeMode.value === 'race') {
    const ticket = findTicket(challengeTicket.value);
    if (!ticket) return 'Choisis un ticket.';
    if (ticket.points > duel.score.value) return 'Solde insuffisant pour ce ticket.';
    return 'Course contre ' + friend + ' sur ' + ticket.name + ' · mise ' + ticket.points + ' pts';
  }
  const stake = challengeStake.value;
  const { minStake, maxStake } = rushConfig.value;
  if (!Number.isInteger(stake) || stake < minStake || stake > maxStake) return 'La mise doit être un nombre entier entre ' + minStake + ' et ' + maxStake + '.';
  if (stake > duel.score.value) return 'Solde insuffisant pour cette mise.';
  return 'Rush contre ' + friend + ' · mise ' + stake + ' pts';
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
  // The first stake the balance covers, rather than one that is greyed out
  const affordable = rushConfig.value.stakes.filter((stake) => stake <= duel.score.value);
  if (affordable.length) challengeStakeChoice.value = affordable[affordable.length - 1] >= 100 ? 100 : affordable[affordable.length - 1];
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
.duel-page {
  padding: 8px 0 24px;
}
.duel-shell {
  display: grid;
  gap: 18px;
  width: min(920px, 100%);
  margin: 0 auto;
}
.duel-card {
  padding: clamp(18px, 3vw, 28px);
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--surface);
  box-shadow: 0 14px 34px rgb(var(--shadow-rgb) / 0.08);
}

/* Header */
.duel-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: clamp(20px, 4vw, 32px);
  border: 1px solid var(--line);
  border-radius: 24px;
  background: linear-gradient(140deg, var(--gradient-from), var(--hero-to));
  box-shadow: 0 14px 34px rgb(var(--shadow-rgb) / 0.08);
}
.duel-hero h1 {
  margin: 2px 0 6px;
  color: var(--text);
  font-size: clamp(2rem, 5vw, 2.8rem);
  line-height: 1.05;
}
.duel-eyebrow {
  margin: 0;
  color: var(--text-soft);
  font-size: .78rem;
  font-weight: 700;
  letter-spacing: .16em;
  text-transform: uppercase;
}
.duel-tagline {
  margin: 0;
  color: var(--text-soft);
}
.duel-balance {
  display: grid;
  justify-items: end;
  padding: 12px 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface-solid);
  color: var(--text-soft);
  font-size: .8rem;
}
.duel-balance strong {
  color: var(--text);
  font-size: 2rem;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.duel-notice {
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--danger);
  border-radius: 14px;
  background: var(--surface);
  color: var(--danger);
  font-weight: 700;
}

/* Invites and waiting */
.duel-invites {
  display: grid;
  gap: 12px;
}
.invite-card,
.waiting-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  border-color: var(--accent-strong);
  background: var(--surface-highlight);
}
.invite-text {
  display: grid;
  flex: 1 1 200px;
  gap: 2px;
  color: var(--text-soft);
  font-size: .88rem;
}
.invite-text strong {
  color: var(--text);
  font-size: 1rem;
}
.invite-actions {
  display: flex;
  gap: 8px;
}
.invite-actions button,
.waiting-card button {
  margin: 0;
}
.avatar {
  display: grid;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  place-items: center;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 900;
}
.avatar.small {
  width: 28px;
  height: 28px;
  font-size: .8rem;
}
.stake-chip {
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: var(--surface-solid);
  color: var(--text);
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pulse {
  width: 14px;
  height: 14px;
  margin: 0 6px;
  border-radius: 50%;
  background: var(--accent-strong);
  animation: pulse 1.4s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgb(var(--shadow-rgb) / 0.25); opacity: 1; }
  50% { box-shadow: 0 0 0 10px rgb(var(--shadow-rgb) / 0); opacity: .6; }
}

/* Builder */
.duel-builder {
  display: grid;
  gap: 26px;
}
.builder-step {
  display: grid;
  gap: 12px;
}
.builder-step h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--text);
  font-size: 1.08rem;
}
.step-number {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: .82rem;
}
.builder-empty {
  margin: 0;
  color: var(--text-soft);
}
.option-grid {
  display: grid;
  gap: 12px;
}
.option-grid.two {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.option-grid.three {
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
}
/* Cards, chips and stake pills share one selectable look */
.option-card,
.friend-chip,
.stake-option {
  position: relative;
  margin: 0;
  border: 2px solid var(--line);
  background: var(--surface-solid);
  box-shadow: none;
  color: var(--text);
  font-weight: 400;
  text-align: left;
}
.option-card:hover:not(:disabled),
.friend-chip:hover:not(:disabled),
.stake-option:hover:not(:disabled) {
  border-color: var(--accent-strong);
  background: var(--surface-solid);
  box-shadow: 0 8px 18px rgb(var(--shadow-rgb) / 0.1);
  transform: translateY(-2px);
}
.option-card:active,
.friend-chip:active,
.stake-option:active {
  box-shadow: none;
  transform: translateY(0);
}
.option-card.is-selected,
.friend-chip.is-selected,
.stake-option.is-selected,
.option-card.is-selected:hover,
.friend-chip.is-selected:hover,
.stake-option.is-selected:hover {
  border-color: var(--accent-strong);
  background: var(--surface-highlight);
}
/* The site-wide button:hover would paint a disabled card in the accent color */
.option-card:disabled,
.stake-option:disabled,
.option-card:disabled:hover,
.stake-option:disabled:hover {
  background: var(--surface-solid);
  box-shadow: none;
  cursor: not-allowed;
  opacity: .45;
  transform: none;
}
.option-card {
  display: grid;
  align-content: start;
  gap: 6px;
  padding: 16px;
  border-radius: 16px;
}
.option-card > span:last-child {
  color: var(--text-soft);
  font-size: .86rem;
  line-height: 1.4;
}
.option-card.is-selected::after {
  position: absolute;
  top: 12px;
  right: 12px;
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  content: "✓";
  font-size: .75rem;
  font-weight: 900;
}
.mode-icon {
  font-size: 1.8rem;
  line-height: 1;
}
.mode-card strong {
  font-size: 1.1rem;
}
.ticket-card img {
  width: 100%;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  border-radius: 10px;
}
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.friend-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  padding: 6px 14px 6px 6px;
  border-radius: 99px;
  font-weight: 700;
}
.stake-option {
  min-width: 84px;
  min-height: 42px;
  padding: 8px 16px;
  border-radius: 99px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.stake-slider {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: end;
  gap: 8px 12px;
  max-width: 520px;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface-solid);
}
.stake-slider label {
  color: var(--text-soft);
  font-size: .86rem;
}
.stake-value {
  color: var(--text);
  font-size: 1.6rem;
  font-weight: 900;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.stake-value small {
  color: var(--text-soft);
  font-size: .8rem;
}
/* The site-wide input style (border, padding, height) does not suit a range */
.stake-slider input[type="range"] {
  grid-column: 1 / -1;
  width: 100%;
  height: 8px;
  min-height: 0;
  margin: 8px 0;
  padding: 0;
  border: 0;
  border-radius: 99px;
  appearance: none;
  background: linear-gradient(to right, var(--accent-strong) var(--fill, 0%), var(--line) var(--fill, 0%));
  cursor: pointer;
}
.stake-slider input[type="range"]:focus {
  box-shadow: 0 0 0 3px var(--focus-ring);
}
.stake-slider input[type="range"]::-webkit-slider-thumb {
  width: 24px;
  height: 24px;
  border: 3px solid var(--surface-solid);
  border-radius: 50%;
  appearance: none;
  background: var(--accent);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.3);
}
.stake-slider input[type="range"]::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border: 3px solid var(--surface-solid);
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.3);
}
.stake-bounds {
  display: flex;
  grid-column: 1 / -1;
  justify-content: space-between;
  color: var(--text-soft);
  font-size: .78rem;
  font-variant-numeric: tabular-nums;
}
.builder-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-top: 20px;
  border-top: 1px solid var(--line-soft);
}
.builder-footer p {
  flex: 1 1 260px;
  margin: 0;
  color: var(--text);
  font-weight: 700;
}
.builder-footer p.is-blocked {
  color: var(--text-soft);
  font-weight: 400;
}
.duel-cta {
  min-height: 52px;
  margin: 0;
  padding: 12px 28px;
  border-radius: 14px;
  font-size: 1.05rem;
}
.duel-cta:disabled {
  cursor: not-allowed;
}
.builder-note {
  margin: -12px 0 0;
  color: var(--text-soft);
  font-size: .8rem;
}
.ghost-button {
  background: transparent;
  border-color: var(--secondary-border);
  box-shadow: none;
  color: var(--text);
}
.ghost-button:hover {
  background: var(--surface-solid);
  box-shadow: none;
}

/* Arena: the duel being played */
.duel-arena {
  text-align: center;
}
.duel-arena .qte-panel .duel-cta {
  margin-top: 6px;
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
@media (prefers-reduced-motion: reduce) {
  .duel-meter span { transition: none; }
  .pulse { animation: none; }
  .option-card, .friend-chip, .stake-option { transition: none; }
}
</style>
