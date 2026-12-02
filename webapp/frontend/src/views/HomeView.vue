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

// CSS class of a security status: green when it is on
function statusClass(value)
{
	if (value)
		return "status-on";
	return "status-off";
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
	<section class="home">
		<p class="home-kicker" aria-hidden="true">♠ ♥ CLB PRIVATE CLUB ♦ ♣</p>
		<h1 class="home-title">{{ t("home.welcome", { name: currentUser?.username }) }}</h1>

		<RouterLink class="home-card home-card-play" to="/game">
			<span class="home-card-icon" aria-hidden="true">🎟</span>
			<div class="home-play-text">
				<h2>{{ t("home.playTitle") }}</h2>
				<p>{{ t("home.playText") }}</p>
			</div>
			<span class="action-link home-play-button">{{ t("home.playButton") }}</span>
		</RouterLink>

		<div class="home-row">
			<figure class="home-card home-quote">
				<p class="home-quote-label">{{ t("home.quoteLabel") }}</p>
				<blockquote>{{ t("home.quote", { text: t("home.quotes." + quote.key) }) }}</blockquote>
				<figcaption>— {{ quote.author }}</figcaption>
				<button type="button" class="secondary-button" @click="newQuote">{{ t("home.quoteOther") }}</button>
			</figure>

			<RouterLink class="home-card" to="/settings">
				<h2>{{ t("home.securityTitle") }}</h2>
				<ul class="status-list">
					<li :class="statusClass(twoFactorOn)">{{ t("home.twoFactorStatus", { status: statusText(twoFactorOn, "home.twoFactorOn", "home.twoFactorOff") }) }}</li>
					<li :class="statusClass(badgeLinked)">{{ t("home.badgeStatus", { status: statusText(badgeLinked, "home.badgeOn", "home.badgeOff") }) }}</li>
				</ul>
				<span class="action-link">{{ t("home.manage") }}</span>
			</RouterLink>
		</div>

		<FriendsPanel />
	</section>
</template>
