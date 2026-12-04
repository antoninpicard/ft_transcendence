<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { request, startBadgeAction, stopBadgeAction, errorMessage } from "../api.js";
import TwoFactorSettings from "../components/TwoFactorSettings.vue";
import ThemeSettings from "../components/ThemeSettings.vue";
import ApiKeySettings from "../components/ApiKeySettings.vue";

const { t } = useI18n();
const linked = ref(null);
const badgeError = ref(null);
const pairingStatus = ref("");
let pairingSocket = null;

// Badge status in the current language: the error of the last fetch, "loading" until the first answer, then linked or not
const badgeStatus = computed(() =>
{
	if (badgeError.value)
		return errorMessage(badgeError.value, "badge");
	if (linked.value === null)
		return t("common.loading");
	return linked.value ? t("settings.badgeLinked") : t("settings.badgeNone");
});

// Fetch whether a badge is currently linked to this account (badgeStatus shows it)
async function refreshBadgeStatus()
{
	const response = await request("GET", "/api/badge");
	if (!response.ok)
	{
		badgeError.value = response;
		return;
	}
	badgeError.value = null;
	linked.value = response.data.linked;
}

// Start badge pairing and show the live pairing status
async function startPairing()
{
	const start = await startBadgeAction("/api/badge/pairing", (message) =>
	{
		if (message.status === "paired")
		{
			pairingStatus.value = t("settings.paired");
			refreshBadgeStatus();
		}
		else if (message.status === "already-linked")
			pairingStatus.value = t("settings.alreadyLinked");
		else if (message.status === "expired")
			pairingStatus.value = t("common.badgeExpired");
	});

	if (start.ignored)
		return;
	if (!start.ok)
	{
		pairingStatus.value = errorMessage(start, "badge");
		return;
	}
	pairingSocket = start.socket;
	pairingStatus.value = t("common.scanBadge");
}

// Unlink the currently linked badge from this account
async function unlink()
{
	const response = await request("DELETE", "/api/badge");
	if (!response.ok)
	{
		pairingStatus.value = errorMessage(response, "badge");
		return;
	}
	pairingStatus.value = t("settings.unlinked");
	refreshBadgeStatus();
}

onMounted(refreshBadgeStatus);
onUnmounted(() => stopBadgeAction(pairingSocket));
</script>

<template>
	<section class="panel panel-wide">
		<h1>{{ t("settings.title") }}</h1>
		<ThemeSettings />

		<h2>{{ t("settings.badgeTitle") }}</h2>
		<p class="form-message" role="status" aria-live="polite">{{ badgeStatus }}</p>
		<div class="mt-6 flex flex-wrap gap-3 [&_button]:mt-0">
			<button type="button" @click="startPairing">{{ t("settings.link") }}</button>
			<button v-if="linked" type="button" class="btn-secondary" @click="unlink">{{ t("settings.unlink") }}</button>
		</div>
		<p v-if="pairingStatus" class="form-message" role="status" aria-live="polite">{{ pairingStatus }}</p>

		<ApiKeySettings />
		<TwoFactorSettings />
	</section>
</template>
