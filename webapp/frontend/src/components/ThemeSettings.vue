<script setup>
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { errorMessage } from "../api.js";
import { THEMES, themeChoice, chooseTheme } from "../theme.js";

const { t } = useI18n();
const status = ref("");
const failed = ref(false);

// Themes drawn in the preview of a card: "auto" shows its light and its dark half
function previewThemes(id)
{
	if (id === "auto")
		return ["biscuit", "chocolat"];
	return [id];
}

// Apply the theme at once; it is saved on the account in the background
async function select(id)
{
	if (id === themeChoice.value)
		return;
	const response = await chooseTheme(id);
	failed.value = !response.ok;
	status.value = response.ok ? t("theme.saved") : errorMessage(response, "theme");
}
</script>

<template>
	<h2>{{ t("theme.title") }}</h2>
	<fieldset class="m-0 grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3 border-0 p-0">
		<legend class="mb-2.5 p-0 text-text-soft">{{ t("theme.legend") }}</legend>
		<label
			v-for="theme in THEMES"
			:key="theme.id"
			class="relative m-0 grid cursor-pointer gap-2 rounded-xl border-2 p-2.5 transition-[border-color,translate] duration-150 hover:-translate-y-0.5 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent-strong"
			:class="themeChoice === theme.id ? 'border-accent-strong bg-surface-soft' : 'border-line bg-surface-warm hover:border-accent'"
		>
			<!-- The radio stays for the keyboard and screen readers; the whole card shows the choice -->
			<input class="absolute size-px min-h-0 opacity-0" type="radio" name="theme" :value="theme.id" :checked="themeChoice === theme.id" @change="select(theme.id)">
			<!-- The preview is drawn with the theme's own tokens: data-theme works on any element -->
			<span class="flex h-16 overflow-hidden rounded-lg border border-line" aria-hidden="true">
				<span v-for="previewTheme in previewThemes(theme.id)" :key="previewTheme" class="grid flex-1 place-items-center bg-bg" :data-theme="previewTheme">
					<span class="grid w-[70%] gap-1.5 rounded-md border border-line bg-surface p-[7px]">
						<span class="h-[5px] rounded-[3px] bg-text"></span>
						<span class="h-[9px] w-[55%] rounded-[3px] bg-accent"></span>
					</span>
				</span>
			</span>
			<span>
				<strong class="block text-text">{{ t("theme.names." + theme.id + ".name") }}</strong>
				<small class="block text-xs/[1.35] text-text-soft">{{ t("theme.names." + theme.id + ".description") }}</small>
			</span>
		</label>
	</fieldset>
	<p v-if="status" class="form-message" :class="{ 'text-danger': failed }" role="status" aria-live="polite">{{ status }}</p>
</template>
