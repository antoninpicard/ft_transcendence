<template>
  <div class="mx-auto grid w-full max-w-[920px] gap-[18px] pt-2 pb-6">
    <header class="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-line bg-linear-140 from-gradient-from to-hero-to p-[clamp(20px,4vw,32px)] shadow-stage">
      <div>
        <p class="m-0 text-[0.78rem] font-bold tracking-[0.16em] text-text-soft uppercase">{{ t("duel.eyebrow") }}</p>
        <h1 class="mt-0.5 mb-1.5 text-[clamp(2rem,5vw,2.8rem)] leading-[1.05] text-text">{{ t("duel.title") }}</h1>
        <p class="m-0 text-text-soft">{{ t("duel.tagline") }}</p>
      </div>
      <div class="grid justify-items-end rounded-2xl border border-line bg-surface-solid px-[18px] py-3 text-xs text-text-soft" :aria-label="t('duel.balance')">
        <span>{{ t("duel.balance") }}</span>
        <strong class="text-[2rem] leading-[1.1] text-text tabular-nums">{{ duel.score.value }}</strong>
        <small>{{ t("duel.points") }}</small>
      </div>
    </header>

    <p v-if="duel.notice.value" class="m-0 rounded-[14px] border border-danger bg-surface px-4 py-3 font-bold text-danger" role="alert">{{ duel.notice.value }}</p>

    <section v-if="duel.invites.value.length" class="grid gap-3" :aria-label="t('duel.invitesLabel')">
      <article v-for="invite in duel.invites.value" :key="invite.id" class="duel-card" :class="INVITE">
        <span :class="AVATAR" aria-hidden="true">{{ initial(invite.challenger.username) }}</span>
        <div :class="INVITE_TEXT">
          <strong class="text-base text-text">{{ t("duel.challengesYou", { name: invite.challenger.username }) }}</strong>
          <span>{{ modeLabel(invite) }}</span>
        </div>
        <span :class="STAKE_CHIP">{{ t("duel.stakePts", { stake: invite.stake }) }}</span>
        <div class="flex gap-2">
          <button type="button" class="m-0" :disabled="duel.busy.value || duel.score.value < invite.stake" @click="duel.accept(invite.id)">{{ t("duel.accept") }}</button>
          <button type="button" class="btn-ghost m-0" @click="duel.cancel(invite.id)">{{ t("duel.decline") }}</button>
        </div>
      </article>
    </section>

    <section v-if="duel.state.value === 'waiting'" class="duel-card" :class="INVITE" role="status">
      <span class="mx-1.5 size-3.5 animate-waiting rounded-full bg-accent-strong" aria-hidden="true"></span>
      <div :class="INVITE_TEXT">
        <strong class="text-base text-text">{{ t("duel.waitingFor", { name: duel.opponent.value?.username }) }}</strong>
        <span>{{ t("duel.inviteExpires", { mode: modeLabel(duel.duel.value) }) }}</span>
      </div>
      <span :class="STAKE_CHIP">{{ t("duel.stakePts", { stake: duel.duel.value.stake }) }}</span>
      <button type="button" class="btn-ghost m-0" @click="duel.cancel(duel.duel.value.id)">{{ t("duel.cancel") }}</button>
    </section>

    <section v-if="inDuel" class="duel-card min-w-0 text-center [overflow-wrap:anywhere]">
      <template v-if="duel.mode.value === 'rush'">
        <h2 class="game-title">{{ t("duel.rushTitle", { name: duel.opponent.value?.username }) }}</h2>
        <p :class="STAKE_LINE">{{ t("duel.rushStake", { stake: duel.duel.value.stake, seconds: rushSeconds }) }}</p>
        <div class="mx-auto mt-3.5 grid max-w-[460px] grid-cols-[1fr_auto_1fr] items-center gap-3" aria-live="polite">
          <div :class="RUSH_SCORE"><span>{{ t("duel.you") }}</span><strong class="text-[2rem] leading-none text-text">{{ duel.myPoints.value }}</strong></div>
          <div class="min-w-[92px] text-center text-[1.6rem] font-black tabular-nums" :class="rushUrgent ? 'text-danger' : 'text-accent-strong'">
            <template v-if="duel.state.value === 'countdown'">{{ duel.countdown.value || t('duel.go') }}</template>
            <template v-else-if="duel.state.value === 'rushing'">{{ t('duel.seconds', { seconds: (duel.rushRemainingMs.value / 1000).toFixed(1) }) }}</template>
            <template v-else>{{ t('duel.end') }}</template>
          </div>
          <div :class="RUSH_SCORE"><span>{{ duel.opponent.value?.username }}</span><strong class="text-[2rem] leading-none text-text">{{ duel.opponentPoints.value }}</strong></div>
        </div>

        <template v-if="duel.state.value === 'rushing'">
          <div class="mt-3.5 flex flex-wrap justify-center gap-2" role="radiogroup" :aria-label="t('duel.ticketPicker')">
            <button
              v-for="(ticket, index) in catalog"
              :key="ticket.id"
              type="button"
              role="radio"
              class="m-0 min-h-[38px] px-3 py-1.5 text-sm"
              :class="{ 'btn-secondary': duel.rushTicket.value !== ticket.id }"
              :aria-checked="duel.rushTicket.value === ticket.id"
              @click="duel.chooseRushTicket(ticket.id)"
            ><kbd class="mr-1 px-[5px]">{{ index + 1 }}</kbd> {{ ticketName(ticket) }} <small class="opacity-85">{{ t("duel.ticketOption", { points: ticket.points, keys: ticket.keys }) }}</small></button>
          </div>
          <div class="scratch-stage">
            <ScratchCard
              v-if="rushCard"
              :image="imageOf(rushCard)"
              :name="ticketName(rushCard)"
              :progress="duel.progress.value"
            />
          </div>
        </template>

        <div class="qte-panel" aria-live="polite">
          <template v-if="duel.state.value === 'rushing'">
            <p v-if="duel.rushOver.value" class="qte-instruction">{{ t("duel.timeUp") }}</p>
            <template v-else-if="duel.rushPlay.value">
              <QteKeys :sequence="duel.sequence.value" :step="duel.step.value" />
              <QteKeypad :keys="gameKeys" @press="duel.press" />
              <p class="qte-feedback" :class="{ 'text-danger': duel.mistake.value }">{{ duelFeedback }}</p>
            </template>
            <p v-else class="qte-instruction">{{ t("duel.nextTicket") }}</p>
          </template>
          <template v-else-if="duel.state.value === 'result'">
            <p :class="[RESULT, resultClass]">{{ resultText }}</p>
            <button type="button" :class="[CTA, 'mt-1.5']" @click="duel.dismiss()">{{ t("duel.newDuel") }}</button>
          </template>
        </div>
      </template>

      <template v-else-if="duelTicket">
        <h2 class="game-title">{{ t("duel.raceTitle", { name: duel.opponent.value?.username }) }}</h2>
        <p :class="STAKE_LINE">{{ t("duel.raceStake", { ticket: ticketName(duelTicket), stake: duel.duel.value.stake }) }}</p>
        <div class="scratch-stage flex flex-wrap items-end justify-center gap-6">
          <div class="flex max-w-[330px] flex-[1_1_260px] flex-col items-center gap-2">
            <span class="font-bold text-text">{{ t("duel.you") }}</span>
            <ScratchCard
              :image="imageOf(duelTicket)"
              :name="ticketName(duelTicket)"
              :progress="duel.progress.value"
              :revealed="duel.state.value === 'result'"
              :prize="duel.result.value ? signed(duel.result.value.delta) : ''"
            />
          </div>
          <div class="flex flex-col items-center gap-2">
            <span class="font-bold text-text">{{ duel.opponent.value?.username }}</span>
            <ScratchCard
              small
              :image="imageOf(duelTicket)"
              :name="ticketName(duelTicket)"
              :progress="duel.opponentProgress.value"
              :revealed="duel.state.value === 'result'"
              :prize="duel.result.value ? signed(-duel.result.value.delta) : ''"
            />
            <div class="h-2 w-40 overflow-hidden rounded-full border border-line bg-surface-soft" role="progressbar" :aria-valuenow="duel.opponentProgress.value" aria-valuemin="0" aria-valuemax="100" :aria-label="t('duel.opponentProgress', { name: duel.opponent.value?.username })">
              <span class="block h-full bg-accent-strong transition-[width] duration-[120ms] ease-out" :style="{ width: duel.opponentProgress.value + '%' }"></span>
            </div>
          </div>
        </div>

        <div class="qte-panel" aria-live="polite">
          <p v-if="duel.state.value === 'countdown'" class="m-0 text-5xl leading-none font-black text-accent-strong">{{ duel.countdown.value || t('duel.go') }}</p>
          <template v-else-if="duel.state.value === 'playing'">
            <p class="qte-instruction">{{ t("game.qteTitle") }}</p>
            <QteKeys :sequence="duel.sequence.value" :step="duel.step.value" />
            <QteKeypad :keys="gameKeys" @press="duel.press" />
            <p class="qte-feedback" :class="{ 'text-danger': duel.mistake.value }">{{ duelFeedback }}</p>
          </template>
          <p v-else-if="duel.state.value === 'revealing'" class="qte-instruction">{{ t("duel.opening") }}</p>
          <template v-else-if="duel.state.value === 'result'">
            <p :class="[RESULT, resultClass]">{{ resultText }}</p>
            <button type="button" :class="[CTA, 'mt-1.5']" @click="duel.dismiss()">{{ t("duel.newDuel") }}</button>
          </template>
          <template v-else-if="duel.state.value === 'error'">
            <p class="game-error" role="alert">{{ duel.error.value }}</p>
            <button type="button" @click="duel.retry()">{{ t("duel.retry") }}</button>
          </template>
        </div>
      </template>
    </section>

    <form v-else-if="!duel.busy.value" class="duel-card grid grid-cols-[minmax(0,1fr)] gap-[26px]" @submit.prevent="sendChallenge">
      <div :class="STEP">
        <h2 :class="STEP_TITLE"><span :class="STEP_NUMBER">1</span> {{ t("duel.step1") }}</h2>
        <div class="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3" role="radiogroup" :aria-label="t('duel.modeLabel')">
          <button
            v-for="option in modeOptions"
            :key="option.id"
            type="button"
            role="radio"
            class="choice choice-card"
            :aria-checked="challengeMode === option.id"
            @click="challengeMode = option.id"
          >
            <span class="text-[1.8rem] leading-none" aria-hidden="true">{{ option.icon }}</span>
            <strong class="text-[1.1rem]">{{ option.title }}</strong>
            <span :class="CARD_TEXT">{{ option.text }}</span>
          </button>
        </div>
      </div>

      <div :class="STEP">
        <h2 :class="STEP_TITLE"><span :class="STEP_NUMBER">2</span> {{ t("duel.step2") }}</h2>
        <p v-if="!friends.length" class="m-0 text-text-soft">
          {{ t("duel.noFriends") }} <RouterLink to="/home#amis">{{ t("duel.findPlayer") }}</RouterLink>
        </p>
        <div v-else :class="CHIP_ROW" role="radiogroup" :aria-label="t('duel.opponentLabel')">
          <button
            v-for="friend in friends"
            :key="friend.user.id"
            type="button"
            role="radio"
            class="choice inline-flex min-h-[42px] max-w-full items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 font-bold [overflow-wrap:anywhere]"
            :aria-checked="challengeFriend === friend.user.id"
            @click="challengeFriend = friend.user.id"
          >
            <span :class="[AVATAR, 'size-7 text-xs']" aria-hidden="true">{{ initial(friend.user.username) }}</span>
            {{ friend.user.username }}
          </button>
        </div>
      </div>

      <div :class="STEP">
        <template v-if="challengeMode === 'race'">
          <h2 :class="STEP_TITLE"><span :class="STEP_NUMBER">3</span> {{ t("duel.step3Ticket") }}</h2>
          <div class="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3" role="radiogroup" :aria-label="t('duel.ticketLabel')">
            <button
              v-for="ticket in catalog"
              :key="ticket.id"
              type="button"
              role="radio"
              class="choice choice-card"
              :aria-checked="challengeTicket === ticket.id"
              :disabled="ticket.points > duel.score.value"
              @click="challengeTicket = ticket.id"
            >
              <img class="aspect-[16/10] w-full rounded-[10px] object-cover" :src="imageOf(ticket)" alt="">
              <strong>{{ ticketName(ticket) }}</strong>
              <span :class="CARD_TEXT">{{ t("duel.ticketStake", { points: ticket.points, keys: ticket.keys }) }}</span>
            </button>
          </div>
        </template>
        <template v-else>
          <h2 :class="STEP_TITLE"><span :class="STEP_NUMBER">3</span> {{ t("duel.step3Stake") }}</h2>
          <div :class="CHIP_ROW" role="radiogroup" :aria-label="t('duel.stakeLabel')">
            <button
              v-for="stake in rushConfig.stakes"
              :key="stake"
              type="button"
              role="radio"
              :class="STAKE_PILL"
              :aria-checked="challengeStakeChoice === stake"
              :disabled="stake > duel.score.value"
              @click="challengeStakeChoice = stake"
            >{{ t("duel.stakePts", { stake }) }}</button>
            <button
              type="button"
              role="radio"
              :class="STAKE_PILL"
              :aria-checked="challengeStakeChoice === 'other'"
              :disabled="sliderMax < rushConfig.minStake"
              @click="chooseOtherStake"
            >{{ t("duel.other") }}</button>
          </div>
          <div v-if="challengeStakeChoice === 'other'" class="grid max-w-[520px] grid-cols-[1fr_auto] items-end gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface-solid px-[18px] py-4">
            <label class="text-[0.86rem] text-text-soft" for="stake-range">{{ t("duel.stakeAmount") }}</label>
            <output for="stake-range" class="text-[1.6rem] leading-none font-black text-text tabular-nums">{{ challengeStakeOther }} <small class="text-xs text-text-soft">pts</small></output>
            <!-- A range is drawn by hand: a filled track up to the value (--fill) and a round thumb -->
            <input
              id="stake-range"
              v-model.number="challengeStakeOther"
              class="col-span-full my-2 h-2 min-h-0 w-full cursor-pointer appearance-none rounded-full border-0 bg-[linear-gradient(to_right,var(--accent-strong)_var(--fill,0%),var(--line)_var(--fill,0%))] p-0 focus:shadow-focus [&::-moz-range-thumb]:size-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-surface-solid [&::-moz-range-thumb]:bg-accent [&::-moz-range-thumb]:shadow-thumb [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-surface-solid [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:shadow-thumb"
              type="range"
              :min="rushConfig.minStake"
              :max="sliderMax"
              step="1"
              :style="{ '--fill': sliderFill + '%' }"
              :aria-valuetext="t('duel.stakePoints', { stake: challengeStakeOther })"
            >
            <div class="col-span-full flex justify-between text-[0.78rem] text-text-soft tabular-nums" aria-hidden="true">
              <span>{{ rushConfig.minStake }}</span>
              <span>{{ t("duel.wholeBalance", { max: sliderMax }) }}</span>
            </div>
          </div>
        </template>
      </div>

      <footer class="flex flex-wrap items-center justify-between gap-3.5 border-t border-line-soft pt-5">
        <p class="m-0 min-w-0 flex-[1_1_260px] [overflow-wrap:anywhere]" :class="canChallenge ? 'font-bold text-text' : 'font-normal text-text-soft'">{{ challengeSummary }}</p>
        <button type="submit" :class="CTA" :disabled="!canChallenge">{{ t("duel.submit") }}</button>
      </footer>
      <p class="-mt-3 mb-0 text-xs text-text-soft">{{ t("duel.leaveWarning") }}</p>
    </form>

    <p class="sample-note">{{ t("game.sampleNote") }}</p>
  </div>
</template>

<script setup>
// The duels page: invites, the challenge form and the duel being played. The duel state
// machine lives in useDuel; the server runs the duel (routes /api/game/duels, socket /ws/game).
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { request } from '../api.js';
import { useDuel } from '../game/useDuel.js';
import { imageOf, ticketName } from '../game/tickets.js';
import ScratchCard from '../components/ScratchCard.vue';
import QteKeys from '../components/QteKeys.vue';
import QteKeypad from '../components/QteKeypad.vue';

const { t } = useI18n();

// Tailwind classes repeated on the page
const INVITE = 'flex min-w-0 flex-wrap items-center gap-3.5 border-accent-strong bg-surface-highlight [overflow-wrap:anywhere]';
const INVITE_TEXT = 'grid min-w-0 flex-[1_1_200px] gap-0.5 text-sm text-text-soft [overflow-wrap:anywhere]';
const AVATAR = 'grid size-11 shrink-0 place-items-center rounded-full bg-accent font-black text-on-accent';
const STAKE_CHIP = 'rounded-full border border-line bg-surface-solid px-3 py-1.5 font-black whitespace-nowrap text-text tabular-nums';
const STAKE_LINE = '-mt-1.5 mb-0 text-center text-sm text-text-soft';
const RUSH_SCORE = 'grid justify-items-center gap-0.5 text-sm text-text-soft [overflow-wrap:anywhere]';
const RESULT = 'mt-0 mb-3 text-[1.15rem] font-black';
const CTA = 'm-0 min-h-[52px] rounded-[14px] px-7 py-3 text-[1.05rem] disabled:cursor-not-allowed';
const STEP = 'grid gap-3';
const STEP_TITLE = 'm-0 flex items-center gap-2.5 text-[1.08rem] text-text';
const STEP_NUMBER = 'grid size-[26px] place-items-center rounded-full bg-accent text-[0.82rem] text-on-accent';
const CARD_TEXT = 'text-[0.86rem] leading-[1.4] text-text-soft';
const CHIP_ROW = 'flex flex-wrap gap-2.5';
const STAKE_PILL = 'choice min-h-[42px] min-w-[84px] rounded-full px-4 py-2 text-center font-black tabular-nums';
const catalog = ref([]);
const gameKeys = ref([]);
const duel = useDuel();

// While a duel is on screen, the keys go to it
const DUEL_SCREENS = ['countdown', 'playing', 'revealing', 'rushing', 'result', 'error'];
const inDuel = computed(() => DUEL_SCREENS.includes(duel.state.value));
const findTicket = (id) => catalog.value.find((ticket) => ticket.id === id);
const duelTicket = computed(() => duel.duel.value && findTicket(duel.duel.value.ticket));
const signed = (delta) => (delta > 0 ? '+' + delta : delta < 0 ? '−' + Math.abs(delta) : '0');

// Rush settings come with the catalog (GET /api/game/catalog)
const rushConfig = ref({ rushMs: 30_000, stakes: [50, 100, 200, 500], minStake: 10, maxStake: 100_000 });
const rushSeconds = computed(() => Math.round(rushConfig.value.rushMs / 1000));
const rushUrgent = computed(() => duel.state.value === 'rushing' && duel.rushRemainingMs.value < 5000);
const rushCard = computed(() => findTicket(duel.rushPlay.value?.ticket ?? duel.rushTicket.value));
const modeLabel = (view) => (view.mode === 'rush'
  ? t('duel.modes.rush', { seconds: rushSeconds.value })
  : t('duel.modes.raceWith', { ticket: ticketName(findTicket(view.ticket) ?? { name: view.ticket }) }));
const initial = (name) => (name ?? '?').charAt(0).toUpperCase();

const modeOptions = computed(() => [
  { id: 'race', icon: '⚡', title: t('duel.modes.race'), text: t('duel.modes.raceText') },
  { id: 'rush', icon: '⏱', title: t('duel.modes.rush', { seconds: rushSeconds.value }), text: t('duel.modes.rushText') },
]);

const duelFeedback = computed(() => {
  if (duel.mistake.value) return t('game.qteMissed');
  return t('game.qteProgress', { done: duel.step.value, total: duel.sequence.value.length });
});

const resultClass = computed(() => {
  const { won, draw } = duel.result.value;
  return draw ? 'text-text' : won ? 'text-success-text' : 'text-danger';
});

const resultText = computed(() => {
  const { mode, won, draw, delta, forfeit, durationMs, opponent, myPoints, opponentPoints } = duel.result.value;
  const name = opponent?.username ?? t('duel.yourOpponent');
  const values = { name, mine: myPoints, theirs: opponentPoints, delta: signed(delta) };
  if (mode === 'rush' && !forfeit) {
    if (draw) return t('duel.result.draw', values);
    return t(won ? 'duel.result.rushWon' : 'duel.result.rushLost', values);
  }
  if (forfeit) return t(won ? 'duel.result.wonForfeit' : 'duel.result.lostForfeit', values);
  if (durationMs == null) return t(won ? 'duel.result.won' : 'duel.result.lost', values);
  return t(won ? 'duel.result.wonIn' : 'duel.result.lostIn', { ...values, time: (durationMs / 1000).toFixed(2) });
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
  if (!friends.value.length) return t('duel.summary.addFriend');
  if (!friend) return t('duel.summary.chooseOpponent');
  if (challengeMode.value === 'race') {
    const ticket = findTicket(challengeTicket.value);
    if (!ticket) return t('duel.summary.chooseTicket');
    if (ticket.points > duel.score.value) return t('duel.summary.ticketTooHigh');
    return t('duel.summary.race', { name: friend, ticket: ticketName(ticket), stake: ticket.points });
  }
  const stake = challengeStake.value;
  const { minStake, maxStake } = rushConfig.value;
  if (!Number.isInteger(stake) || stake < minStake || stake > maxStake) return t('duel.summary.stakeRange', { min: minStake, max: maxStake });
  if (stake > duel.score.value) return t('duel.summary.stakeTooHigh');
  return t('duel.summary.rush', { name: friend, stake });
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
  gameKeys.value = response.data.keys;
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
