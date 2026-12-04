<script setup>
import { useI18n } from "vue-i18n";
import { LANGUAGES, setLanguage } from "../i18n.js";

// Native select: keyboard and screen reader support for free. Each language is written in its own
// language (lang attribute too), so anyone can find theirs whatever the current language is.
const { t, locale } = useI18n();
</script>

<template>
	<select class="min-h-9 w-auto cursor-pointer px-2.5 py-1.5" :value="locale" :aria-label="t('language.label')" @change="setLanguage($event.target.value)">
		<option v-for="lang in LANGUAGES" :key="lang" :value="lang" :lang="lang">{{ t("language." + lang) }}</option>
	</select>
</template>
