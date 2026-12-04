<script setup>
import { useI18n } from "vue-i18n";

// One scratch ticket: the cover slides away with the progress (0 to 100), then the prize shows.
// Shared by the solo game and the duels.
defineProps({
	image: { type: String, required: true },
	name: { type: String, required: true },
	progress: { type: Number, default: 0 },
	revealed: { type: Boolean, default: false },
	prize: { type: [String, Number], default: "" },
	label: { type: String, default: "" },
	small: { type: Boolean, default: false }
});

const { t } = useI18n();
</script>

<template>
	<div class="relative overflow-hidden rounded-[13px] bg-surface-soft" :class="small ? 'w-full max-w-40 shadow-ticket-small' : 'w-full max-w-[330px] shadow-ticket'">
		<img class="invisible block h-auto w-full" :src="image" :alt="t('game.ticketAlt', { name })">
		<div v-if="revealed" class="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-prize-bg text-prize-text">
			<strong class="leading-none font-black" :class="small ? 'text-[2.2rem]' : 'text-[clamp(3rem,10vw,5rem)]'">{{ prize }}</strong>
			<span class="text-xs font-black tracking-[0.18em]">{{ label || t("game.prizeUnit") }}</span>
		</div>
		<!-- The cover is cut from the left as the keys are typed (clip-path follows the progress) -->
		<img
			class="pointer-events-none absolute inset-0 block size-full object-fill transition-[clip-path] duration-[160ms] ease-out [clip-path:inset(0_0_0_var(--scratch-progress,0%))]"
			:class="{ invisible: revealed }"
			:style="{ '--scratch-progress': progress + '%' }"
			:src="image"
			:alt="t('game.coverAlt', { name })"
		>
	</div>
</template>
