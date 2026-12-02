<template>
  <div class="game-page scratch-page">
    <div class="game-shell">
      <div class="game-layout">
        <GameSocialPanel />

        <section class="game-center scratch-center">
          <template v-if="game.ticket.value">
            <h2 class="game-title">{{ ticketName(game.ticket.value) }}</h2>
            <div class="scratch-stage">
              <ScratchCard
                :image="imageOf(game.ticket.value)"
                :name="ticketName(game.ticket.value)"
                :progress="game.progress.value"
                :revealed="game.state.value === 'revealed'"
                :prize="game.points.value ?? ''"
              />
            </div>

            <div class="qte-panel" aria-live="polite">
              <template v-if="game.state.value === 'starting' || game.state.value === 'scratching'">
                <p class="qte-instruction">{{ t("game.qteTitle") }}</p>
                <QteKeys :sequence="game.sequence.value" :step="game.step.value" />
                <p class="qte-feedback" :class="{ 'has-error': game.mistake.value }">{{ feedback }}</p>
              </template>
              <p v-else-if="game.state.value === 'revealing'" class="qte-instruction">{{ t("game.opening") }}</p>
              <button v-else-if="game.state.value === 'revealed'" type="button" @click="game.start(game.ticket.value)">{{ t("game.replay") }} <kbd>{{ t("game.enterKey") }}</kbd></button>
              <template v-else-if="game.state.value === 'error'">
                <p class="game-error" role="alert">{{ game.error.value }}</p>
                <button type="button" @click="game.retry()">{{ t("game.retry") }}</button>
              </template>
            </div>
          </template>
          <p v-else-if="catalogError" class="game-error" role="alert">{{ catalogError }}</p>
          <p v-else class="qte-instruction">{{ t("game.loadingTickets") }}</p>
        </section>

        <aside class="game-right-column">
          <section class="game-panel game-picker">
            <h2 class="panel-heading">{{ t("game.picker") }}</h2>
            <section v-for="group in ticketGroups" :key="group.level" class="ticket-level">
              <h3>{{ group.level }} <span>{{ t("game.keysCount", { count: group.keys }) }}</span></h3>
              <a
                v-for="ticket in group.tickets"
                :key="ticket.id"
                href="#"
                :class="{ 'is-selected': game.ticket.value?.id === ticket.id }"
                @click.prevent="game.start(ticket)"
              >
                <img class="mini-ticket-art" :src="imageOf(ticket)" :alt="t('game.previewAlt', { name: ticketName(ticket) })">
                <span><strong>{{ ticketName(ticket) }}</strong><small>{{ t("game.toWin", { points: ticket.points }) }}</small></span>
              </a>
            </section>
          </section>

          <section class="game-panel leaderboard">
            <h2 class="panel-heading">{{ t("game.leaderboard") }}</h2>
            <p class="leaderboard-kicker">{{ t("game.leaderboardKicker") }}</p>
            <div v-for="player in leaderboardRows" :key="player.key" class="leader-row" :class="{ 'player-row': player.current }">
              <span class="leader-rank">{{ player.rank }}</span><strong>{{ player.name }}</strong><span class="leader-score">{{ player.score }}</span>
            </div>
            <p v-if="leaderboard.error.value" class="game-error" role="alert">{{ leaderboard.error.value }}</p>
          </section>
        </aside>
      </div>
      <p class="sample-note">{{ t("game.sampleNote") }}</p>
    </div>
  </div>
</template>

<script setup>
// This view only displays the solo game: the tickets come from the API (GET /api/game/catalog),
// the ticket state machine lives in useScratchTicket, the scoreboard in useLeaderboard.
// The duels have their own page (DuelView).
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import '../game.css';
import { request, errorMessage } from '../api.js';
import { currentUser } from '../session.js';
import { useScratchTicket } from '../game/useScratchTicket.js';
import { useLeaderboard } from '../game/useLeaderboard.js';
import { imageOf, ticketName, levelName } from '../game/tickets.js';
import ScratchCard from '../components/ScratchCard.vue';
import QteKeys from '../components/QteKeys.vue';
import GameSocialPanel from '../components/social/GameSocialPanel.vue';

const { t } = useI18n();
const catalog = ref([]);
const catalogError = ref('');
const leaderboard = useLeaderboard();
const game = useScratchTicket({ onRevealed: leaderboard.set });

async function loadCatalog() {
  const response = await request('GET', '/api/game/catalog');
  if (!response.ok) {
    catalogError.value = errorMessage(response, 'game');
    return;
  }
  catalog.value = response.data.items;
  game.setKeys(response.data.keys);
  // Start with the most expensive ticket, as before
  if (catalog.value.length) game.start(catalog.value[catalog.value.length - 1]);
}

// Tickets grouped by level, in catalog order (the club has no money: a ticket costs nothing, it only pays points).
// The level is translated here, so the groups follow a language change.
const ticketGroups = computed(() => {
  const groups = [];
  for (const ticket of catalog.value) {
    const level = levelName(ticket);
    let group = groups.find((g) => g.level === level);
    if (!group) groups.push(group = { level, keys: ticket.keys, tickets: [] });
    group.tickets.push(ticket);
  }
  return groups;
});

const feedback = computed(() => {
  if (game.state.value === 'starting') return t('game.preparing');
  if (game.mistake.value) return t('game.qteMissed');
  return t('game.qteProgress', { done: game.step.value, total: game.sequence.value.length });
});

function handleKeydown(event) {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (event.key === 'Enter') return handleEnter(event);
  if (game.press(event.key.toUpperCase())) event.preventDefault();
}

// Enter replays the same ticket once it is revealed, so the hands stay on the keyboard.
// On a focused button or link, Enter keeps its own meaning (it clicks it).
function handleEnter(event) {
  if (event.target instanceof HTMLElement && event.target.closest('button, a')) return;
  if (game.state.value !== 'revealed') return;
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
    name: entry.user.id === myId ? t('game.youName', { name: entry.user.username }) : entry.user.username,
    score: t('game.points', { score: entry.score }),
    current: entry.user.id === myId,
  }));
  if (!rows.some((row) => row.current)) {
    rows.push({ key: 'me', rank: rankLabel(me.rank), name: t('game.you'), score: t('game.points', { score: me.score }), current: true });
  }
  return rows;
});

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  loadCatalog();
  leaderboard.startPolling();
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  leaderboard.stopPolling();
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
</style>
