<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { request, errorMessage } from "../api.js";

const CODE_PATTERN = /^[0-9]{6}$/;

const router = useRouter();
const { t } = useI18n();

const code = ref("");
const error = ref("");
const loading = ref(false);

// Send the 6-digit code of the authenticator app to finish the login, then go home
async function submitCode()
{
	if (!CODE_PATTERN.test(code.value))
	{
		error.value = t("common.codeFormat");
		return;
	}
	error.value = "";
	loading.value = true;
	const response = await request("POST", "/api/auth/2fa/verify", { code: code.value });
	loading.value = false;
	if (!response.ok)
	{
		error.value = errorMessage(response, "twoFactorLogin");
		code.value = "";
		return;
	}
	router.push("/home");
}
</script>

<template>
	<section class="panel [&_button]:w-full [&>p]:my-[18px] [&>p]:text-center">
		<h1>{{ t("twoFactor.title") }}</h1>
		<p>{{ t("twoFactor.intro") }}</p>
		<form class="grid gap-2.5" novalidate @submit.prevent="submitCode">
			<label for="code">{{ t("common.code") }}</label>
			<input id="code" v-model="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
			<button type="submit" :disabled="loading">{{ loading ? t("twoFactor.submitting") : t("twoFactor.submit") }}</button>
			<p v-if="error" class="form-message text-danger" role="alert">{{ error }}</p>
		</form>
		<p><RouterLink to="/login">{{ t("twoFactor.restart") }}</RouterLink></p>
	</section>
</template>
