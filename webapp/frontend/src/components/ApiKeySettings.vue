<script setup>
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { request, errorMessage } from "../api.js";

const { t } = useI18n();

const keyRecord = ref(null);
const secretKey = ref("");
const loading = ref(true);
const generating = ref(false);
const deleting = ref(false);
const copied = ref(false);
const status = ref("");
const failed = ref(false);

// The API returns the secret only when a key is created; listing keys never reveals it again.
async function refresh()
{
	loading.value = true;
	const response = await request("GET", "/api/keys");
	loading.value = false;

	if (!response.ok)
	{
		failed.value = true;
		status.value = errorMessage(response, "apiKey");
		return;
	}

	keyRecord.value = response.data.items?.[0] ?? null;
	secretKey.value = "";
	copied.value = false;
	status.value = "";
	failed.value = false;
}

async function generate()
{
	if (generating.value || keyRecord.value)
		return;

	generating.value = true;
	status.value = "";
	failed.value = false;

	const response = await request("POST", "/api/keys", { name: t("apiKeySettings.defaultName") });
	generating.value = false;

	if (!response.ok)
	{
		failed.value = true;
		status.value = errorMessage(response, "apiKey");
		return;
	}

	keyRecord.value = response.data;
	secretKey.value = response.data.key ?? "";
	if (!secretKey.value)
	{
		failed.value = true;
		status.value = t("apiKeySettings.missing");
		return;
	}
	status.value = "";
}

async function copy()
{
	if (!secretKey.value)
		return;

	try
	{
		await navigator.clipboard.writeText(secretKey.value);
		copied.value = true;
		failed.value = false;
		status.value = t("apiKeySettings.copiedStatus");
	}
	catch
	{
		copied.value = false;
		failed.value = true;
		status.value = t("apiKeySettings.copyFailed");
	}
}

async function remove()
{
	if (!keyRecord.value || deleting.value)
		return;

	deleting.value = true;
	status.value = "";
	failed.value = false;

	const response = await request("DELETE", "/api/keys/" + encodeURIComponent(keyRecord.value.id));
	deleting.value = false;

	if (!response.ok)
	{
		failed.value = true;
		status.value = errorMessage(response, "apiKey");
		return;
	}

	await refresh();
	if (!failed.value)
		status.value = keyRecord.value
			? t("apiKeySettings.deletedOther")
			: t("apiKeySettings.deleted");
}

onMounted(refresh);
</script>

<template>
	<section class="mt-8 border-t border-line-soft pt-6">
		<h2 class="mt-0 text-[1.12rem] text-text">{{ t("apiKeySettings.title") }}</h2>
		<p class="mb-4 text-sm text-text-soft">
			{{ t("apiKeySettings.intro") }}
		</p>

		<p v-if="loading" class="form-message" role="status" aria-live="polite">{{ t("apiKeySettings.loading") }}</p>

		<template v-else-if="keyRecord">
			<div v-if="secretKey" class="grid gap-3">
				<p class="rounded-lg border border-danger/40 bg-danger/5 px-3 py-3 text-sm font-semibold text-danger" role="alert">
					{{ t("apiKeySettings.warning") }}
				</p>
				<label for="private-api-key" class="block text-sm font-medium text-text">{{ t("apiKeySettings.label") }}</label>
				<div class="flex flex-col gap-2 min-[480px]:flex-row">
					<input
						id="private-api-key"
						:value="secretKey"
						type="text"
						readonly
						autocomplete="off"
						spellcheck="false"
						class="min-w-0 flex-1 rounded-lg border border-line bg-surface-warm px-3 py-2.5 font-mono text-sm text-text"
					>
					<button type="button" class="mt-0 shrink-0" @click="copy">{{ copied ? t("apiKeySettings.copied") : t("apiKeySettings.copy") }}</button>
				</div>
			</div>
			<p v-else class="form-message" role="status">
				{{ t("apiKeySettings.exists") }}
			</p>

			<button type="button" class="btn-secondary mt-3" :disabled="deleting" @click="remove">
				{{ deleting ? t("apiKeySettings.deleting") : t("apiKeySettings.delete") }}
			</button>
		</template>

		<template v-else>
			<p class="mb-3 text-sm text-text-soft">{{ t("apiKeySettings.none") }}</p>
			<button type="button" class="mt-0" :disabled="generating" @click="generate">
				{{ generating ? t("apiKeySettings.generating") : t("apiKeySettings.generate") }}
			</button>
		</template>

		<p v-if="status" class="form-message mt-3" :class="{ 'text-danger': failed }" role="status" aria-live="polite">{{ status }}</p>
	</section>
</template>
