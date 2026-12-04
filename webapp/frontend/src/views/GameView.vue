<template>
  <div class="mx-auto w-full max-w-[1440px]">
    <!-- Social on the left, ticket in the middle, picker and leaderboard on the right; two columns on a tablet, one on a phone -->
    <div class="grid grid-cols-[minmax(300px,1.05fr)_minmax(320px,1.2fr)_minmax(245px,0.85fr)] items-start gap-[18px] max-[1100px]:grid-cols-[minmax(280px,1fr)_minmax(300px,1fr)] max-[1100px]:gap-4 max-[760px]:grid-cols-1 max-[760px]:gap-3.5">
      <GameSocialPanel class="col-start-1 row-start-1 max-[1100px]:col-span-full max-[1100px]:row-start-2 max-[760px]:row-start-auto" />

      <section class="col-start-2 row-start-1 min-h-[510px] min-w-0 rounded-[20px] border border-line bg-linear-160 from-gradient-from to-gradient-to p-7 text-center shadow-stage max-[1100px]:col-start-1 max-[760px]:row-start-auto max-[760px]:min-h-0 max-[620px]:px-[13px] max-[620px]:py-4 max-[380px]:px-2.5 max-[380px]:py-3.5">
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
              <QteKeypad :keys="gameKeys" @press="game.press" />
              <p class="qte-feedback" :class="{ 'text-danger': game.mistake.value }">{{ feedback }}</p>
            </template>
            <p v-else-if="game.state.value === 'revealing'" class="qte-instruction">{{ t("game.opening") }}</p>
            <button v-else-if="game.state.value === 'revealed'" type="button" @click="game.start(game.ticket.value)">{{ t("game.replay") }} <kbd class="ml-1.5 text-[0.75em] opacity-85">{{ t("game.enterKey") }}</kbd></button>
            <template v-else-if="game.state.value === 'error'">
              <p class="game-error" role="alert">{{ game.error.value }}</p>
              <button type="button" @click="game.retry()">{{ t("game.retry") }}</button>
            </template>
          </div>
        </template>
        <p v-else-if="catalogError" class="game-error" role="alert">{{ catalogError }}</p>
        <p v-else class="qte-instruction">{{ t("game.loadingTickets") }}</p>
      </section>

      <aside class="col-start-3 row-start-1 grid min-w-0 content-start gap-3.5 max-[1100px]:col-start-2 max-[760px]:col-start-1 max-[760px]:row-start-auto">
        <section class="game-panel">
          <h2 class="mt-0 mb-3.5 text-[1.12rem] text-text">{{ t("game.picker") }}</h2>
          <section v-for="group in ticketGroups" :key="group.level" class="mt-3 border-t border-line-soft pt-3">
            <h3 class="mt-0 mb-2 flex items-center justify-between text-base text-accent-strong">{{ group.level }} <span class="text-[0.68rem] font-normal text-text-muted">{{ t("game.keysCount", { count: group.keys }) }}</span></h3>
            <a
              v-for="ticket in group.tickets"
              :key="ticket.id"
              href="#"
              class="mt-[7px] flex items-center gap-2.5 rounded-[10px] border p-2 font-normal text-text no-underline transition-[border-color,background-color,translate] duration-150 hover:translate-x-0.5 hover:bg-surface-soft hover:text-text"
              :class="game.ticket.value?.id === ticket.id ? 'border-accent-strong bg-surface-soft' : 'border-transparent bg-surface-warm hover:border-line'"
              @click.prevent="game.start(ticket)"
            >
              <img class="block h-[42px] w-[58px] shrink-0 rounded-[5px] object-cover" :src="imageOf(ticket)" :alt="t('game.previewAlt', { name: ticketName(ticket) })">
              <span><strong class="block text-[0.82rem]">{{ ticketName(ticket) }}</strong><small class="mt-px block text-[0.7rem] text-text-soft">{{ t("game.toWin", { points: ticket.points }) }}</small></span>
            </a>
          </section>
        </section>

        <section class="game-panel relative max-[760px]:grid max-[760px]:grid-cols-2 max-[760px]:gap-x-4 max-[620px]:grid-cols-1">
          <h2 class="col-span-full mt-0 mb-3.5 text-[1.12rem] text-text">{{ t("game.leaderboard") }}</h2>
          <p class="col-span-full -mt-2 mb-3.5 text-[0.82rem] text-text-soft">{{ t("game.leaderboardKicker") }}</p>
          <div
            v-for="player in leaderboardRows"
            :key="player.key"
            class="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2 border-t border-line-soft py-2.5 text-sm max-[1100px]:grid-cols-[24px_minmax(0,1fr)_auto] max-[1100px]:gap-1.5"
            :class="{ '-mx-2 mt-2.5 -mb-1 rounded-[9px] bg-surface-highlight px-2': player.current }"
          >
            <span class="font-bold text-accent-strong">{{ player.rank }}</span><strong class="[overflow-wrap:anywhere]">{{ player.name }}</strong><span class="text-[0.82rem] font-bold whitespace-nowrap text-text-soft">{{ player.score }}</span>
          </div>
          <p v-if="leaderboard.error.value" class="game-error" role="alert">{{ leaderboard.error.value }}</p>
        </section>
      </aside>
    </div>
    <p class="sample-note">{{ t("game.sampleNote") }}</p>
  </div>
</template>

<script setup>
// This view only displays the solo game: the tickets come from the API (GET /api/game/catalog),
// the ticket state machine lives in useScratchTicket, the scoreboard in useLeaderboard.
// The duels have their own page (DuelView).
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { request, errorMessage } from '../api.js';
import { currentUser } from '../session.js';
import { useScratchTicket } from '../game/useScratchTicket.js';
import { useLeaderboard } from '../game/useLeaderboard.js';
import { imageOf, ticketName, levelName } from '../game/tickets.js';
import ScratchCard from '../components/ScratchCard.vue';
import QteKeys from '../components/QteKeys.vue';
import QteKeypad from '../components/QteKeypad.vue';
import GameSocialPanel from '../components/social/GameSocialPanel.vue';

const { t } = useI18n();
const catalog = ref([]);
const catalogError = ref('');
const gameKeys = ref([]);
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
  gameKeys.value = response.data.keys;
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
