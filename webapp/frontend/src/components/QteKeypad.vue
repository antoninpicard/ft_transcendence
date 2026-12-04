<script setup>
import { useI18n } from "vue-i18n";

// On-screen game keys for touch screens (phone, tablet): a tap does what the key of the keyboard does.
// Hidden when the main pointer is a mouse, so the desktop page does not change. Shared by solo and duels.
defineProps({
	keys: { type: Array, required: true }
});
const emit = defineEmits(["press"]);

const { t } = useI18n();
</script>

<template>
	<div class="mt-3 hidden flex-wrap justify-center gap-2 pointer-coarse:flex" role="group" :aria-label="t('game.keypadLabel')">
		<button
			v-for="key in keys"
			:key="key"
			type="button"
			class="m-0 min-h-12 min-w-12 px-0 py-0 text-lg"
			@click="emit('press', key)"
		>{{ key }}</button>
	</div>
</template>
