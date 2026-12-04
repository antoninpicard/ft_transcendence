<script setup>
import { onMounted, ref } from "vue";
import { request, errorMessage } from "../api.js";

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

	const response = await request("POST", "/api/keys", { name: "Clé API personnelle" });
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
		status.value = "La clé a été créée, mais le serveur ne l'a pas renvoyée. Elle ne pourra plus être affichée.";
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
		status.value = "Clé copiée dans le presse-papiers.";
	}
	catch
	{
		copied.value = false;
		failed.value = true;
		status.value = "Copie impossible dans ce navigateur. Sélectionne la clé pour la copier manuellement.";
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
			? "Clé API supprimée. Une autre clé existe encore sur ton compte."
			: "Clé API supprimée. Tu peux en générer une nouvelle.";
}

onMounted(refresh);
</script>

<template>
	<section class="mt-8 border-t border-line-soft pt-6">
		<h2 class="mt-0 text-[1.12rem] text-text">Clé API privée</h2>
		<p class="mb-4 text-sm text-text-soft">
			Cette clé permet d'authentifier tes requêtes API. Garde-la secrète et ne la partage pas.
		</p>

		<p v-if="loading" class="form-message" role="status" aria-live="polite">Vérification de ta clé API…</p>

		<template v-else-if="keyRecord">
			<div v-if="secretKey" class="grid gap-3">
				<p class="rounded-lg border border-danger/40 bg-danger/5 px-3 py-3 text-sm font-semibold text-danger" role="alert">
					Attention, c'est la dernière fois que tu verras ta clé !
				</p>
				<label for="private-api-key" class="block text-sm font-medium text-text">Ta clé privée</label>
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
					<button type="button" class="mt-0 shrink-0" @click="copy">{{ copied ? "Copiée ✓" : "Copier" }}</button>
				</div>
			</div>
			<p v-else class="form-message" role="status">
				Une clé API existe déjà sur ton compte. Pour des raisons de sécurité, elle ne peut plus être affichée.
			</p>

			<button type="button" class="btn-secondary mt-3" :disabled="deleting" @click="remove">
				{{ deleting ? "Suppression…" : "Supprimer ma clé API" }}
			</button>
		</template>

		<template v-else>
			<p class="mb-3 text-sm text-text-soft">Tu n'as pas encore de clé API personnelle.</p>
			<button type="button" class="mt-0" :disabled="generating" @click="generate">
				{{ generating ? "Génération…" : "Générer ma clé API privée" }}
			</button>
		</template>

		<p v-if="status" class="form-message mt-3" :class="{ 'text-danger': failed }" role="status" aria-live="polite">{{ status }}</p>
	</section>
</template>
