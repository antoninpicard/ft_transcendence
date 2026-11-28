<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { request, startBadgeAction } from "../api.js";


const router = useRouter();
const { t, te } = useI18n();
const route = useRoute();

const identifier = ref("");
const password = ref("");
const error = ref("");
const loading = ref(false);
const badgeStatus = ref("");
let badgeSocket = null;

// Same rules as the backend: return the first problem in the form, or "" if it is valid
function formProblem()
{
	const trimmed = identifier.value.trim();
	if (trimmed.length === 0)
		return t("login.errors.identifierEmpty");
	if (trimmed.length > 254)
		return t("login.errors.identifierTooLong");
	if (password.value.length === 0)
		return t("login.errors.passwordEmpty");
	return "";
}

// Turn a /api/auth/login status code into a message for the user
function loginErrorMessage(status)
{
	if (status === 401)
		return t("login.errors.badCredentials");
	if (status === 429)
		return t("login.errors.tooManyAttempts");
	return t("login.errors.server");
}

// After a successful first step, go to the 2FA code page if the API asks for it, otherwise go home
function goAfterLogin(data)
{
	if (data.twoFactorRequired)
		router.push("/login/2fa");
	else
		router.push("/home");
}

// Validate the form, log in with an email or a username, then continue to the code page or home
async function submitLogin()
{
	error.value = formProblem();
	if (error.value)
		return;

	loading.value = true;
	const body = { identifier: identifier.value.trim(), password: password.value };
	const response = await request("POST", "/api/auth/login", body);
	loading.value = false;
	if (!response.ok)
	{
		error.value = loginErrorMessage(response.status);
		return;
	}
	goAfterLogin(response.data);
}

// Leave the site for the 42 intranet: the API redirects there, then back to /home
function loginWith42()
{
	window.location.href = "/api/auth/42";
}

// Start badge login and confirm it once the server sends a login token
async function startBadgeLogin()
{
	badgeSocket?.close();
	const start = await startBadgeAction("/api/badge/login", async (message) =>
	{
		if (message.status === "login-ready")
		{
			const confirm = await request("POST", "/api/badge/login/confirm", { token: message.token });
			if (confirm.ok)
				goAfterLogin(confirm.data);
			else
				badgeStatus.value = t("login.errors.badgeLogin");
		}
		else if (message.status === "unknown-badge")
			badgeStatus.value = t("login.errors.unknownBadge");
	});

	if (!start.ok)
	{
		badgeStatus.value = start.error;
		return;
	}
	badgeSocket = start.socket;
	badgeStatus.value = t("common.scanBadge");
}

// Show why the 42 login failed when the API sent us back with ?oauth_error=... (only the codes of login.oauth)
function showOauthError()
{
	const key = "login.oauth." + route.query.oauth_error;
	if (typeof route.query.oauth_error === "string" && te(key))
		error.value = t(key);
}

onMounted(showOauthError);
onUnmounted(() => badgeSocket?.close());
</script>

<template>
	<section class="auth-page">
		<h1>{{ t("login.title") }}</h1>
		<form novalidate @submit.prevent="submitLogin">
			<label for="identifier">{{ t("login.identifier") }}</label>
			<input id="identifier" v-model="identifier" name="identifier" type="text" autocomplete="username" maxlength="254" required>
			<label for="password">{{ t("login.password") }}</label>
			<input id="password" v-model="password" name="password" type="password" autocomplete="current-password" maxlength="128" required>
			<button type="submit" :disabled="loading">{{ loading ? t("login.submitting") : t("login.submit") }}</button>
			<p v-if="error" class="form-message error-message" role="alert">{{ error }}</p>
		</form>

		<p><RouterLink to="/signup">{{ t("login.noAccount") }}</RouterLink></p>

		<button type="button" @click="loginWith42">{{ t("login.with42") }}</button>
		<button type="button" class="secondary-button" @click="startBadgeLogin">{{ t("login.withBadge") }}</button>
		<p v-if="badgeStatus" class="form-message" role="status" aria-live="polite">{{ badgeStatus }}</p>
	</section>
</template>
