<script setup>
import { watchEffect } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { currentUser } from "./session.js";
import { request } from "./api.js";
import LanguageSwitcher from "./components/LanguageSwitcher.vue";
import { isDark, toggleDark } from "./theme.js";

const router = useRouter();
const route = useRoute();
const { t } = useI18n();

// Log out, forget the account and go back to the login page
async function logout()
{
	await request("POST", "/api/auth/logout");
	currentUser.value = null;
	router.replace("/login");
}

// Tab title of the current page, in the current language: runs again on each navigation and language change
watchEffect(() =>
{
	if (route.meta.title)
		document.title = t("app.documentTitle", { page: t(route.meta.title) });
});
</script>

<template>
	<div class="app-shell">
		<header class="site-header">
			<RouterLink class="site-brand" to="/">CLB Private Club 🍪</RouterLink>
			<div class="site-header-end">
				<nav :aria-label="t('app.navLabel')">
					<button
						type="button"
						class="secondary-button theme-toggle"
						:aria-label="isDark ? t('app.toLightTheme') : t('app.toDarkTheme')"
						:title="isDark ? t('app.lightTheme') : t('app.darkTheme')"
						@click="toggleDark"
					>{{ isDark ? "☀️" : "🌙" }}</button>
					<template v-if="currentUser">
						<RouterLink to="/home">{{ t("app.home") }}</RouterLink>
						<RouterLink to="/game">{{ t("app.game") }}</RouterLink>
						<RouterLink to="/duels">{{ t("app.duels") }}</RouterLink>
						<RouterLink :to="'/profile/' + currentUser.id">{{ t("app.profile") }}</RouterLink>
						<RouterLink to="/settings">{{ t("app.settings") }}</RouterLink>
						<button type="button" class="secondary-button" @click="logout">{{ t("app.logout") }}</button>
					</template>
					<template v-else>
						<RouterLink to="/login">{{ t("app.login") }}</RouterLink>
						<RouterLink to="/signup">{{ t("app.signup") }}</RouterLink>
					</template>
				</nav>
				<LanguageSwitcher />
			</div>
		</header>

		<main>
			<RouterView />
		</main>

		<footer class="site-footer">
			<RouterLink to="/privacy">{{ t("app.privacy") }}</RouterLink>
			<RouterLink to="/terms">{{ t("app.terms") }}</RouterLink>
		</footer>
	</div>
</template>
