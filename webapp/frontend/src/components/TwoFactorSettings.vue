<script setup>
import { ref, computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import QRCode from "qrcode";
import { request, errorMessage } from "../api.js";

const CODE_PATTERN = /^[0-9]{6}$/;

const { t } = useI18n();
const enabled = ref(null);
const statusError = ref(null);
const qrImage = ref("");
const secret = ref("");
const code = ref("");
const message = ref("");

// 2FA status in the current language: the error of the last fetch, "loading" until the first answer, then on or off
const status = computed(() =>
{
	if (statusError.value)
		return errorMessage(statusError.value, "twoFactorSettings");
	if (enabled.value === null)
		return t("common.loading");
	return enabled.value ? t("twoFactorSettings.on") : t("twoFactorSettings.off");
});

// Fetch whether 2FA is on for this account (status shows it)
async function refreshStatus()
{
	const response = await request("GET", "/api/auth/2fa");
	if (!response.ok)
	{
		statusError.value = response;
		return;
	}
	statusError.value = null;
	enabled.value = response.data.enabled;
}

// Return an error message if the typed code is not 6 digits, or ""
function codeProblem()
{
	if (!CODE_PATTERN.test(code.value))
		return t("common.codeFormat");
	return "";
}

// First activation step: ask the API for a new secret and draw its QR code
async function startSetup()
{
	message.value = "";
	const response = await request("POST", "/api/auth/2fa/setup");
	if (!response.ok)
	{
		message.value = errorMessage(response, "twoFactorSettings");
		return;
	}
	secret.value = response.data.secret;
	qrImage.value = await QRCode.toDataURL(response.data.otpauthUrl);
}

// Second activation step: send the first code of the app to prove the QR code was scanned
async function confirmEnable()
{
	message.value = codeProblem();
	if (message.value)
		return;
	const response = await request("POST", "/api/auth/2fa/enable", { code: code.value });
	code.value = "";
	if (!response.ok)
	{
		message.value = errorMessage(response, "twoFactorSettings");
		return;
	}
	qrImage.value = "";
	secret.value = "";
	message.value = t("twoFactorSettings.enabled");
	refreshStatus();
}

// Turn 2FA off with a current code from the app
async function disable()
{
	message.value = codeProblem();
	if (message.value)
		return;
	const response = await request("POST", "/api/auth/2fa/disable", { code: code.value });
	code.value = "";
	if (!response.ok)
	{
		message.value = errorMessage(response, "twoFactorSettings");
		return;
	}
	message.value = t("twoFactorSettings.off");
	refreshStatus();
}

onMounted(refreshStatus);
</script>

<template>
	<h2>{{ t("twoFactorSettings.title") }}</h2>
	<p class="form-message" role="status" aria-live="polite">{{ status }}</p>

	<div v-if="enabled === false && !qrImage" class="mt-6 flex flex-wrap gap-3 [&_button]:mt-0">
		<button type="button" @click="startSetup">{{ t("twoFactorSettings.enable") }}</button>
	</div>

	<form v-if="enabled === false && qrImage" class="mt-4 grid gap-2.5" novalidate @submit.prevent="confirmEnable">
		<p>{{ t("twoFactorSettings.scan") }}</p>
		<img class="justify-self-center rounded-[9px] border border-line bg-white" :src="qrImage" :alt="t('twoFactorSettings.qrAlt')" width="200" height="200">
		<i18n-t keypath="twoFactorSettings.manualKey" tag="p">
			<template #secret><code>{{ secret }}</code></template>
		</i18n-t>
		<i18n-t keypath="twoFactorSettings.warning" tag="p" class="form-message border-l-4 border-accent-strong" role="note">
			<template #label><strong>{{ t("twoFactorSettings.warningLabel") }}</strong></template>
		</i18n-t>
		<label for="enable-code">{{ t("common.code") }}</label>
		<input id="enable-code" v-model="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
		<button type="submit">{{ t("twoFactorSettings.confirm") }}</button>
	</form>

	<form v-if="enabled" class="mt-4 grid gap-2.5" novalidate @submit.prevent="disable">
		<p class="form-message border-l-4 border-accent-strong" role="note">{{ t("twoFactorSettings.disableWarning") }}</p>
		<label for="disable-code">{{ t("twoFactorSettings.currentCode") }}</label>
		<input id="disable-code" v-model="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
		<button type="submit" class="btn-secondary">{{ t("twoFactorSettings.disable") }}</button>
	</form>

	<p v-if="message" class="form-message" role="status" aria-live="polite">{{ message }}</p>
</template>
