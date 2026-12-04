<script setup>
import { ref, onMounted } from "vue";
import { currentUser } from "../session.js";
import { request } from "../api.js";
import { useI18n } from "vue-i18n";
import FriendsPanel from "../components/FriendsPanel.vue";

// Motivation quotes: the text is the key home.quotes.<key> of the translation files
const QUOTES = [
	{ key: "q1", author: "anpicard" },
	{ key: "q2", author: "anpicard" },
	{ key: "q3", author: "tmarion" },
	{ key: "q4", author: "tmarion" },
	{ key: "q5", author: "fdeleard" },
	{ key: "q6", author: "fdeleard" },
	{ key: "q7", author: "allefran" },
	{ key: "q8", author: "allefran" },
	{ key: "q9", author: "lucnavar" },
	{ key: "q10", author: "lucnavar" }
];

const { t } = useI18n();
const quote = ref(QUOTES[0]);
const twoFactorOn = ref(null);
const badgeLinked = ref(null);

// Pick a random motivation quote, different from the one already shown
function newQuote()
{
	let next = quote.value;
	while (next === quote.value)
		next = QUOTES[Math.floor(Math.random() * QUOTES.length)];
	quote.value = next;
}

// Ask the API whether the account has 2FA on and a badge linked, for the security card
async function loadSecurity()
{
	const twoFactor = await request("GET", "/api/auth/2fa");
	if (twoFactor.ok)
		twoFactorOn.value = twoFactor.data.enabled;
	const badge = await request("GET", "/api/badge");
	if (badge.ok)
		badgeLinked.value = badge.data.linked;
}

// Text of a security status: "…" while loading, then the translated "on" or "off" text
function statusText(value, onKey, offKey)
{
	if (value === null)
		return "…";
	if (value)
		return t(onKey);
	return t(offKey);
}

// Tailwind classes of a security status: green when it is on, red otherwise
function statusClass(value)
{
	if (value)
		return "bg-success-bg text-success-text";
	return "bg-surface-soft text-danger";
}

// On arrival: a first motivation quote and the security status of the account
function init()
{
	newQuote();
	loadSecurity();
}

onMounted(init);
</script>

<template>
	<section class="mx-auto my-5 w-full max-w-[900px]">
		<p class="m-0 text-center text-sm font-bold tracking-[0.3em] text-accent-strong" aria-hidden="true">♠ ♥ CLB PRIVATE CLUB ♦ ♣</p>
		<h1 class="mt-1.5 mb-[22px] text-center text-[clamp(1.8rem,5vw,2.6rem)] [overflow-wrap:anywhere]">{{ t("home.welcome", { name: currentUser?.username }) }}</h1>

		<RouterLink class="card mb-5 flex-row items-center gap-6 border-2 border-accent bg-linear-150 from-gradient-from to-hero-to p-[clamp(24px,5vw,40px)] max-[620px]:flex-col max-[620px]:text-center" to="/game">
			<span class="text-[clamp(4rem,12vw,6.5rem)] leading-none" aria-hidden="true">🎟</span>
			<div class="grid flex-1 gap-2">
				<h2 class="m-0 text-[clamp(1.6rem,4vw,2.3rem)] text-text">{{ t("home.playTitle") }}</h2>
				<p class="m-0 text-[1.05rem] text-text-soft">{{ t("home.playText") }}</p>
			</div>
			<span class="action-link self-center px-6 py-3.5 text-lg whitespace-nowrap max-[620px]:w-full max-[620px]:text-center">{{ t("home.playButton") }}</span>
		</RouterLink>

		<div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
			<figure class="card">
				<p class="m-0 text-sm font-bold tracking-[0.05em] text-text-soft">{{ t("home.quoteLabel") }}</p>
				<blockquote class="m-0 text-lg text-text italic">{{ t("home.quote", { text: t("home.quotes." + quote.key) }) }}</blockquote>
				<figcaption class="font-bold text-accent-strong">— {{ quote.author }}</figcaption>
				<button type="button" class="btn-secondary mt-auto self-start" @click="newQuote">{{ t("home.quoteOther") }}</button>
			</figure>

			<RouterLink class="card" to="/settings">
				<h2 class="m-0 text-accent-strong">{{ t("home.securityTitle") }}</h2>
				<ul class="m-0 grid list-none gap-1.5 p-0">
					<li class="rounded-lg px-2.5 py-1.5" :class="statusClass(twoFactorOn)">{{ t("home.twoFactorStatus", { status: statusText(twoFactorOn, "home.twoFactorOn", "home.twoFactorOff") }) }}</li>
					<li class="rounded-lg px-2.5 py-1.5" :class="statusClass(badgeLinked)">{{ t("home.badgeStatus", { status: statusText(badgeLinked, "home.badgeOn", "home.badgeOff") }) }}</li>
				</ul>
				<span class="action-link mt-auto self-start">{{ t("home.manage") }}</span>
			</RouterLink>
		</div>

		<FriendsPanel />
	</section>
</template>
