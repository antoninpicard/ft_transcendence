import { computed, ref } from "vue";
import { request } from "../api.js";
import { currentUser } from "../session.js";
import { applyKey } from "./scratchRules.js";
import { useGameSocket } from "./useGameSocket.js";

// A 1v1 duel, as a state machine. Two modes:
//   race: one ticket, one sequence for both; the first correct reveal wins
//     idle ─challenge─▶ waiting ─accepted─▶ countdown ─start─▶ playing ─last key─▶ revealing ─▶ result
//   rush: 30 seconds to open as many tickets as possible; the higher total wins
//     idle ─challenge─▶ waiting ─accepted─▶ countdown ─start─▶ rushing (ticket after ticket) ─end─▶ result
// An accepted invite skips "waiting"; declined / cancelled / expired go back to idle.
// The server runs the duel (routes /api/game/duels, socket /ws/game): this only displays it.
// Every server view goes through apply(), so a page that missed events catches up with
// GET /api/game/duels/current.
const LATE_GRACE_MS = 1500;
const RUSH_END_GRACE_MS = 2500;

const CLOSED_NOTICES = {
	declined: (name) => name + " a refusé le duel.",
	cancelled: (name) => name + " a annulé son invitation.",
	expired: () => "Le duel a expiré, aucun point n'a bougé."
};

export function useDuel({ onRevealed, onFinished } = {})
{
	const state = ref("idle");
	const duel = ref(null);
	const invites = ref([]);
	const score = ref(0);
	const sequence = ref([]);
	const step = ref(0);
	const mistake = ref(false);
	const opponentStep = ref(0);
	const clock = ref(Date.now());
	const result = ref(null);
	const notice = ref("");
	const error = ref("");
	// Rush: the ticket type chosen, the ticket being scratched, both totals
	const rushTicket = ref("");
	const rushPlay = ref(null);
	const rushBuying = ref(false);
	const scores = ref({ challenger: 0, opponent: 0 });

	// Local time minus server time, from the last server view: the timers use the server clock
	let clockOffset = 0;
	let clockTimer = null;
	let lastAsked = 0;
	let gameKeys = [];
	let tickets = [];

	const socket = useGameSocket({ onOpen: refresh });

	const myId = computed(() => currentUser.value?.id);
	const iAmChallenger = computed(() => duel.value?.challenger.id === myId.value);
	const opponent = computed(() =>
	{
		if (!duel.value)
			return null;
		return iAmChallenger.value ? duel.value.opponent : duel.value.challenger;
	});
	const mode = computed(() => duel.value?.mode ?? "race");
	const busy = computed(() => state.value !== "idle");
	const progress = computed(() => percent(step.value));
	const opponentProgress = computed(() => percent(opponentStep.value));
	const serverTime = (iso) => Date.parse(iso) + clockOffset;
	const countdown = computed(() => (duel.value?.startsAt ? Math.max(0, Math.ceil((serverTime(duel.value.startsAt) - clock.value) / 1000)) : 0));
	const rushRemainingMs = computed(() => (duel.value?.endsAt ? Math.max(0, serverTime(duel.value.endsAt) - clock.value) : 0));
	const rushOver = computed(() => state.value === "rushing" && rushRemainingMs.value === 0);
	const myPoints = computed(() => (iAmChallenger.value ? scores.value.challenger : scores.value.opponent));
	const opponentPoints = computed(() => (iAmChallenger.value ? scores.value.opponent : scores.value.challenger));

	function percent(count)
	{
		return sequence.value.length ? Math.round((count / sequence.value.length) * 100) : 0;
	}

	function apply(view)
	{
		if (!view)
		{
			// Nothing open on the server: keep a result on screen until it is dismissed
			if (state.value !== "result")
				reset();
			return;
		}
		// A view sent before the end of the duel on screen (a slow refresh): the result stands
		if (state.value === "result" && view.id === duel.value?.id)
			return;
		duel.value = view;
		clockOffset = Date.now() - Date.parse(view.serverNow);
		if (view.scores)
			scores.value = view.scores;
		invites.value = invites.value.filter((invite) => invite.id !== view.id);
		if (view.status === "pending")
			state.value = "waiting";
		else if (view.status === "active" && Date.parse(view.startsAt) > Date.parse(view.serverNow))
			startCountdown();
		else if (view.status === "active" && view.mode === "rush")
			startRush();
		else if (view.status === "active" && view.sequence)
			startPlaying(view.sequence);
		else if (view.status === "active")
			startCountdown();
		else if (view.status === "finished" || view.status === "forfeit")
			showResult(view);
	}

	function reset()
	{
		stopClock();
		state.value = "idle";
		duel.value = null;
		sequence.value = [];
		step.value = 0;
		mistake.value = false;
		opponentStep.value = 0;
		rushPlay.value = null;
		scores.value = { challenger: 0, opponent: 0 };
	}

	// One timer for the countdown and the rush: it also catches up when an event was missed
	function startClock()
	{
		if (clockTimer)
			return;
		const tick = () =>
		{
			clock.value = Date.now();
			const late = (iso, graceMs) => iso && clock.value - serverTime(iso) > graceMs && clock.value - lastAsked > LATE_GRACE_MS;
			// The start event was missed (socket down): ask the server
			if (state.value === "countdown" && late(duel.value?.startsAt, LATE_GRACE_MS))
				ask();
			// The rush is over but no result came: ask the server
			if (state.value === "rushing" && late(duel.value?.endsAt, RUSH_END_GRACE_MS))
				ask();
		};
		tick();
		clockTimer = setInterval(tick, 100);
	}

	function ask()
	{
		lastAsked = Date.now();
		refresh();
	}

	function stopClock()
	{
		clearInterval(clockTimer);
		clockTimer = null;
	}

	function startCountdown()
	{
		if (state.value === "countdown")
			return;
		state.value = "countdown";
		sequence.value = [];
		step.value = 0;
		opponentStep.value = 0;
		startClock();
	}

	function startPlaying(keys)
	{
		stopClock();
		// Already typing this sequence (a refresh during the duel): keep the progress
		if ((state.value === "playing" || state.value === "revealing") && sequence.value.join("") === keys)
			return;
		sequence.value = keys.split("");
		step.value = 0;
		mistake.value = false;
		state.value = "playing";
	}

	function startRush()
	{
		if (state.value === "rushing")
			return;
		state.value = "rushing";
		startClock();
		buyRushTicket();
	}

	function showResult(view)
	{
		stopClock();
		duel.value = view;
		if (view.scores)
			scores.value = view.scores;
		const won = view.winnerId === myId.value;
		const draw = view.winnerId === null;
		result.value = {
			mode: view.mode,
			won,
			draw,
			delta: draw ? 0 : (won ? view.stake : -view.stake),
			forfeit: view.status === "forfeit",
			durationMs: view.durationMs,
			myPoints: myPoints.value,
			opponentPoints: opponentPoints.value,
			opponent: opponent.value
		};
		rushPlay.value = null;
		state.value = "result";
		onFinished?.();
		refresh();
	}

	async function refresh()
	{
		const response = await request("GET", "/api/game/duels/current");
		if (!response.ok)
		{
			// Without this, the balance would quietly read 0 and every stake would look too high
			notice.value = response.error || "Duels indisponibles pour le moment.";
			return;
		}
		invites.value = response.data.invites;
		score.value = response.data.score;
		apply(response.data.duel);
	}

	async function act(url, body, fallback)
	{
		notice.value = "";
		const response = await request("POST", url, body);
		if (!response.ok)
		{
			notice.value = response.error || fallback;
			refresh();
			return null;
		}
		return response.data;
	}

	// choice: { mode: "race", ticket } or { mode: "rush", stake }
	async function challenge(opponentId, choice)
	{
		const view = await act("/api/game/duels", { opponentId, ...choice }, "Impossible d'envoyer le défi.");
		if (view)
			apply(view);
	}

	async function accept(id)
	{
		const view = await act("/api/game/duels/" + id + "/accept", undefined, "Impossible d'accepter ce duel.");
		if (view)
			apply(view);
	}

	async function cancel(id)
	{
		const view = await act("/api/game/duels/" + id + "/cancel", undefined, "Impossible d'annuler ce duel.");
		if (!view)
			return;
		invites.value = invites.value.filter((invite) => invite.id !== id);
		if (duel.value?.id === id)
			reset();
	}

	// Keys of the game and tickets of the catalog: the rush picks its tickets in it
	function setCatalog(keys, items)
	{
		gameKeys = keys;
		tickets = items;
		if (!rushTicket.value && items.length)
			rushTicket.value = items[items.length - 1].id;
	}

	// Rush: the ticket type for the next tickets; a ticket being scratched is swapped at once
	function chooseRushTicket(id)
	{
		if (id === rushTicket.value || !tickets.some((ticket) => ticket.id === id))
			return;
		rushTicket.value = id;
		if (state.value === "rushing" && !rushOver.value)
			buyRushTicket();
	}

	async function buyRushTicket()
	{
		const id = duel.value.id;
		rushBuying.value = true;
		rushPlay.value = null;
		sequence.value = [];
		step.value = 0;
		mistake.value = false;
		const wanted = rushTicket.value;
		const response = await request("POST", "/api/game/duels/" + id + "/tickets", { ticket: wanted });
		// Left the rush, or another ticket type was chosen meanwhile (its own purchase is on the way)
		if (duel.value?.id !== id || state.value !== "rushing" || wanted !== rushTicket.value)
			return;
		rushBuying.value = false;
		if (!response.ok)
		{
			// Time is up (409): the result comes with the end of the rush
			if (response.status !== 409)
				notice.value = response.error || "Impossible de prendre un ticket.";
			return;
		}
		rushPlay.value = response.data;
		sequence.value = response.data.sequence.split("");
	}

	async function revealRushTicket()
	{
		const id = duel.value.id;
		const play = rushPlay.value;
		rushPlay.value = null;
		rushBuying.value = true;
		const response = await request("POST", "/api/game/duels/" + id + "/tickets/" + play.id + "/reveal", { keys: sequence.value.join("") });
		if (duel.value?.id !== id || state.value !== "rushing")
			return;
		if (response.ok)
			scores.value = response.data.scores;
		else if (response.status !== 409)
			notice.value = response.error || "Le ticket n'a pas pu être ouvert.";
		if (rushOver.value)
		{
			rushBuying.value = false;
			sequence.value = [];
			return;
		}
		buyRushTicket();
	}

	// Returns false when the key is not for the duel, so the page can let it through
	function press(key)
	{
		if (state.value === "rushing")
			return pressRush(key);
		if (state.value !== "playing" || !gameKeys.includes(key))
			return false;
		const before = step.value;
		const next = applyKey(sequence.value, step.value, key);
		step.value = next.step;
		mistake.value = next.mistake;
		if (next.step !== before)
			socket.send({ type: "progress", count: next.step });
		if (next.complete)
			reveal();
		return true;
	}

	// Rush: 1, 2, 3… pick the ticket type, the game keys scratch the current ticket
	function pressRush(key)
	{
		const index = Number.parseInt(key, 10) - 1;
		if (/^[1-9]$/.test(key) && tickets[index])
		{
			chooseRushTicket(tickets[index].id);
			return true;
		}
		if (!gameKeys.includes(key))
			return false;
		if (!rushPlay.value || rushOver.value)
			return true;
		const next = applyKey(sequence.value, step.value, key);
		step.value = next.step;
		mistake.value = next.mistake;
		if (next.complete)
			revealRushTicket();
		return true;
	}

	async function reveal()
	{
		const id = duel.value.id;
		state.value = "revealing";
		error.value = "";
		const response = await request("POST", "/api/game/duels/" + id + "/reveal", { keys: sequence.value.join("") });
		if (duel.value?.id !== id || state.value !== "revealing")
			return;
		if (response.ok)
		{
			onRevealed?.(response.data.leaderboard);
			return showResult(response.data.duel);
		}
		// Network error, rate limit or server error: the duel may still be on, sending again can work
		if (response.status === 0 || response.status === 429 || response.status >= 500)
		{
			error.value = response.error || "Le ticket n'a pas pu être ouvert.";
			state.value = "error";
			return;
		}
		// The opponent was faster (409), or the duel is over: the server view says how it ended
		if (response.status === 409 || response.status === 404)
			return refresh();
		// Refused (too fast): start the sequence over
		notice.value = response.error;
		step.value = 0;
		state.value = "playing";
	}

	function retry()
	{
		if (state.value === "error")
			reveal();
	}

	function dismiss()
	{
		result.value = null;
		reset();
		refresh();
	}

	socket.on("duel:invite", ({ duel: invite }) =>
	{
		if (!invites.value.some((existing) => existing.id === invite.id))
			invites.value = [invite, ...invites.value];
	});
	socket.on("duel:accepted", ({ duel: view }) => apply(view));
	socket.on("duel:start", ({ duelId, sequence: keys }) =>
	{
		if (duel.value?.id !== duelId)
			return;
		if (duel.value.mode === "rush")
			startRush();
		else if (keys)
			startPlaying(keys);
	});
	socket.on("duel:progress", ({ duelId, userId, count }) =>
	{
		if (duel.value?.id === duelId && userId !== myId.value)
			opponentStep.value = count;
	});
	socket.on("duel:score", ({ duelId, scores: totals }) =>
	{
		if (duel.value?.id === duelId)
			scores.value = totals;
	});
	socket.on("duel:finished", ({ duel: view }) =>
	{
		if (duel.value?.id === view.id && state.value !== "result")
			showResult(view);
	});
	socket.on("duel:closed", ({ duelId, status }) =>
	{
		const invite = invites.value.find((existing) => existing.id === duelId);
		invites.value = invites.value.filter((existing) => existing.id !== duelId);
		if (duel.value?.id !== duelId)
			return;
		notice.value = (CLOSED_NOTICES[status] ?? CLOSED_NOTICES.expired)((opponent.value ?? invite?.challenger)?.username ?? "Votre adversaire");
		reset();
	});

	function start()
	{
		socket.open();
	}

	function stop()
	{
		stopClock();
		socket.close();
	}

	return {
		state, duel, mode, invites, score, sequence, step, mistake, opponent, opponentStep, progress, opponentProgress,
		countdown, result, notice, error, busy,
		rushTicket, rushPlay, rushBuying, rushRemainingMs, rushOver, myPoints, opponentPoints,
		start, stop, refresh, challenge, accept, cancel, press, retry, dismiss, setCatalog, chooseRushTicket
	};
}
