<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { request, errorMessage } from "../api.js";

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const router = useRouter();
const { t } = useI18n();

const username = ref("");
const email = ref("");
const password = ref("");
const error = ref("");
const loading = ref(false);

// Same rules as the backend: return the first problem in the form, or "" if it is valid
function formProblem()
{
	if (!USERNAME_PATTERN.test(username.value.trim()))
		return t("signup.errors.username");
	if (!EMAIL_PATTERN.test(email.value.trim()))
		return t("signup.errors.email");
	if (password.value.length < 8)
		return t("signup.errors.passwordShort");
	if (password.value.length > 128)
		return t("signup.errors.passwordLong");
	return "";
}

// Validate the signup form, submit it, and go home on success (the API opens the session)
async function submitSignup()
{
	error.value = formProblem();
	if (error.value)
		return;

	loading.value = true;
	const body = { username: username.value.trim(), email: email.value.trim(), password: password.value };
	const response = await request("POST", "/api/auth/register", body);
	loading.value = false;
	if (!response.ok)
	{
		error.value = errorMessage(response, "signup");
		return;
	}
	router.push("/home");
}
</script>

<template>
	<section class="panel [&_button]:w-full [&>p]:my-[18px] [&>p]:text-center">
		<h1>{{ t("signup.title") }}</h1>
		<form class="grid gap-2.5" novalidate @submit.prevent="submitSignup">
			<label for="username">{{ t("signup.username") }}</label>
			<input id="username" v-model="username" name="username" type="text" autocomplete="username" minlength="3" maxlength="20" required>
			<label for="email">{{ t("signup.email") }}</label>
			<input id="email" v-model="email" name="email" type="email" autocomplete="email" required>
			<label for="password">{{ t("signup.password") }}</label>
			<input id="password" v-model="password" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
			<button type="submit" :disabled="loading">{{ loading ? t("signup.submitting") : t("signup.submit") }}</button>
			<p v-if="error" class="form-message text-danger" role="alert">{{ error }}</p>
		</form>
		<p><RouterLink to="/login">{{ t("signup.haveAccount") }}</RouterLink></p>
	</section>
</template>
