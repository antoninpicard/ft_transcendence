import { computed, ref } from "vue";
import { request } from "../api.js";
import { currentUser } from "../session.js";
import { applyKey } from "./scratchRules.js";
import { useGameSocket } from "./useGameSocket.js";

// A 1v1 duel, as a state machine:
//   idle ──challenge──▶ waiting ──accepted──▶ countdown ──start──▶ playing ──last key──▶ revealing ──▶ result
//     ▲      (invite accepted) ───────────────────┘                    ▲                    │
//     └──── declined / cancelled / expired ── dismiss ◀── result ◀─────┴─ opponent won ─────┘
// The server runs the duel (routes /api/game/duels, socket /ws/game): this only displays it.
// Every server view goes through apply(), so a page that missed events catches up with
// GET /api/game/duels/current.
const COUNTDOWN_GRACE_MS = 1500;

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
	const remainingMs = ref(0);
	const result = ref(null);
	const notice = ref("");
	const error = ref("");

	// Local time minus server time, from the last server view: the countdown uses the server clock
	let clockOffset = 0;
	let countdownTimer = null;
	let gameKeys = [];

	const socket = useGameSocket({ onOpen: refresh });

	const myId = computed(() => currentUser.value?.id);
	const opponent = computed(() =>
	{
		if (!duel.value)
			return null;
		return duel.value.challenger.id === myId.value ? duel.value.opponent : duel.value.challenger;
	});
	const busy = computed(() => state.value !== "idle");
	const progress = computed(() => percent(step.value));
	const opponentProgress = computed(() => percent(opponentStep.value));
	const countdown = computed(() => Math.max(0, Math.ceil(remainingMs.value / 1000)));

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
		invites.value = invites.value.filter((invite) => invite.id !== view.id);
		if (view.status === "pending")
			state.value = "waiting";
		else if (view.status === "active" && view.sequence)
			startPlaying(view.sequence);
		else if (view.status === "active")
			startCountdown();
		else if (view.status === "finished" || view.status === "forfeit")
			showResult(view);
	}

	function reset()
	{
		stopCountdown();
		state.value = "idle";
		duel.value = null;
		sequence.value = [];
		step.value = 0;
		mistake.value = false;
		opponentStep.value = 0;
	}

	function startCountdown()
	{
		if (state.value === "countdown")
			return;
		state.value = "countdown";
		sequence.value = [];
		step.value = 0;
		opponentStep.value = 0;
		stopCountdown();
		let lastAsked = 0;
		const tick = () =>
		{
			remainingMs.value = Date.parse(duel.value.startsAt) + clockOffset - Date.now();
			// The start event was missed (socket down): ask the server for the sequence, now and then
			if (remainingMs.value < -COUNTDOWN_GRACE_MS && Date.now() - lastAsked > COUNTDOWN_GRACE_MS)
			{
				lastAsked = Date.now();
				refresh();
			}
		};
		tick();
		countdownTimer = setInterval(tick, 100);
	}

	function stopCountdown()
	{
		clearInterval(countdownTimer);
		countdownTimer = null;
	}

	function startPlaying(keys)
	{
		stopCountdown();
		// Already typing this sequence (a refresh during the duel): keep the progress
		if ((state.value === "playing" || state.value === "revealing") && sequence.value.join("") === keys)
			return;
		sequence.value = keys.split("");
		step.value = 0;
		mistake.value = false;
		state.value = "playing";
	}

	function showResult(view)
	{
		stopCountdown();
		duel.value = view;
		const won = view.winnerId === myId.value;
		result.value = {
			won,
			delta: won ? view.stake : -view.stake,
			forfeit: view.status === "forfeit",
			durationMs: view.durationMs,
			opponent: opponent.value
		};
		state.value = "result";
		onFinished?.();
		refresh();
	}

	async function refresh()
	{
		const response = await request("GET", "/api/game/duels/current");
		if (!response.ok)
			return;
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

	async function challenge(opponentId, ticketId)
	{
		const view = await act("/api/game/duels", { opponentId, ticket: ticketId }, "Impossible d'envoyer le défi.");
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

	function setKeys(keys)
	{
		gameKeys = keys;
	}

	// Returns false when the key is not for the duel, so the page can let it through
	function press(key)
	{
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
		if (duel.value?.id === duelId)
			startPlaying(keys);
	});
	socket.on("duel:progress", ({ duelId, userId, count }) =>
	{
		if (duel.value?.id === duelId && userId !== myId.value)
			opponentStep.value = count;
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
		stopCountdown();
		socket.close();
	}

	return {
		state, duel, invites, score, sequence, step, mistake, opponent, opponentStep, progress, opponentProgress,
		countdown, result, notice, error, busy,
		start, stop, refresh, challenge, accept, cancel, press, retry, dismiss, setKeys
	};
}
