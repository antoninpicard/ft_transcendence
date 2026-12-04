<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const UPDATED = new Date(2026, 11, 2);
// Keys of privacy.collect and privacy.security in the translation files, in display order
const COLLECTED = ["identity", "password", "id42", "badge", "friends", "game", "apiKeys", "sessions"];
const SECURITY = ["https", "bruteForce", "badge"];

const { t, locale } = useI18n();

// Date of the last update, written the way the current language writes dates
const updated = computed(() => UPDATED.toLocaleDateString(locale.value, { dateStyle: "long" }));
</script>

<template>
	<article class="panel panel-wide">
		<h1>{{ t("privacy.title") }}</h1>
		<p>{{ t("common.lastUpdate", { date: updated }) }}</p>

		<p>{{ t("privacy.intro") }}</p>

		<h2>{{ t("privacy.collectTitle") }}</h2>
		<ul>
			<i18n-t v-for="item in COLLECTED" :key="item" keypath="privacy.item" tag="li">
				<template #label><strong>{{ t("privacy.collect." + item + ".label") }}</strong></template>
				<template #text>{{ t("privacy.collect." + item + ".text") }}</template>
			</i18n-t>
		</ul>

		<h2>{{ t("privacy.whyTitle") }}</h2>
		<p>{{ t("privacy.why") }}</p>

		<h2>{{ t("privacy.cookiesTitle") }}</h2>
		<ul>
			<i18n-t keypath="privacy.item" tag="li">
				<template #label><code>sid</code></template>
				<template #text>{{ t("privacy.cookieSid") }}</template>
			</i18n-t>
			<i18n-t keypath="privacy.item" tag="li">
				<template #label><code>oauth_state</code></template>
				<template #text>{{ t("privacy.cookieOauth") }}</template>
			</i18n-t>
			<i18n-t keypath="privacy.item" tag="li">
				<template #label><code>twofa_pending</code></template>
				<template #text>{{ t("privacy.cookieTwoFactor") }}</template>
			</i18n-t>
		</ul>
		<i18n-t keypath="privacy.cookiesNote" tag="p">
			<template #httpOnly><code>HttpOnly</code></template>
			<template #secure><code>Secure</code></template>
		</i18n-t>
		<p>{{ t("privacy.storageNote") }}</p>

		<h2>{{ t("privacy.securityTitle") }}</h2>
		<ul>
			<li v-for="item in SECURITY" :key="item">{{ t("privacy.security." + item) }}</li>
		</ul>

		<h2>{{ t("privacy.thirdPartyTitle") }}</h2>
		<p>{{ t("privacy.thirdParty") }}</p>

		<h2>{{ t("privacy.retentionTitle") }}</h2>
		<p>{{ t("privacy.retention") }}</p>

		<h2>{{ t("privacy.rightsTitle") }}</h2>
		<p>{{ t("privacy.rights") }}</p>
	</article>
</template>
