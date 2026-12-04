<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const UPDATED = new Date(2026, 10, 25);
// Keys of terms.account and terms.use in the translation files, in display order
const ACCOUNT = ["required", "secret", "lostBadge", "personal"];
const USE = ["accounts", "attacks", "messages", "automation"];

const { t, locale } = useI18n();

// Date of the last update, written the way the current language writes dates
const updated = computed(() => UPDATED.toLocaleDateString(locale.value, { dateStyle: "long" }));
</script>

<template>
	<article class="panel panel-wide">
		<h1>{{ t("terms.title") }}</h1>
		<p>{{ t("common.lastUpdate", { date: updated }) }}</p>

		<p>{{ t("terms.intro") }}</p>

		<h2>{{ t("terms.serviceTitle") }}</h2>
		<p>{{ t("terms.service") }}</p>

		<h2>{{ t("terms.accountTitle") }}</h2>
		<ul>
			<li v-for="item in ACCOUNT" :key="item">{{ t("terms.account." + item) }}</li>
		</ul>

		<h2>{{ t("terms.useTitle") }}</h2>
		<ul>
			<li v-for="item in USE" :key="item">{{ t("terms.use." + item) }}</li>
		</ul>
		<p>{{ t("terms.suspend") }}</p>

		<h2>{{ t("terms.availabilityTitle") }}</h2>
		<p>{{ t("terms.availability") }}</p>

		<h2>{{ t("terms.responsibleTitle") }}</h2>
		<p>{{ t("terms.responsible") }}</p>

		<h2>{{ t("terms.dataTitle") }}</h2>
		<i18n-t keypath="terms.data" tag="p">
			<template #link><RouterLink to="/privacy">{{ t("app.privacy") }}</RouterLink></template>
		</i18n-t>
	</article>
</template>
