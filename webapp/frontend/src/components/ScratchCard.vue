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
	<div class="scratch-ticket" :class="{ 'is-small': small }">
		<img class="ticket-art ticket-size" :src="image" :alt="t('game.ticketAlt', { name })">
		<div v-if="revealed" class="revealed-prize">
			<strong>{{ prize }}</strong>
			<span>{{ label || t("game.prizeUnit") }}</span>
		</div>
		<img
			class="ticket-art ticket-cover"
			:class="{ 'is-scratched': revealed }"
			:style="{ '--scratch-progress': progress + '%' }"
			:src="image"
			:alt="t('game.coverAlt', { name })"
		>
	</div>
</template>

<style scoped>
.scratch-ticket {
	position: relative;
	width: min(100%, 330px);
	overflow: hidden;
	border-radius: 13px;
	background: var(--surface-soft);
	box-shadow: 0 13px 22px rgb(var(--shadow-rgb) / 0.24);
}
.scratch-ticket.is-small {
	width: min(100%, 160px);
	box-shadow: 0 6px 12px rgb(var(--shadow-rgb) / 0.2);
}
.ticket-art {
	display: block;
	width: 100%;
	height: auto;
}
.ticket-size {
	visibility: hidden;
}
.ticket-cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: fill;
	clip-path: inset(0 0 0 var(--scratch-progress, 0%));
	transition: clip-path .16s ease-out;
	pointer-events: none;
}
.ticket-cover.is-scratched {
	visibility: hidden;
}
.revealed-prize {
	position: absolute;
	inset: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 5px;
	color: var(--prize-text);
	background: var(--prize-bg);
}
.revealed-prize strong {
	font-size: clamp(3rem, 10vw, 5rem);
	line-height: 1;
	font-weight: 900;
}
.is-small .revealed-prize strong {
	font-size: 2.2rem;
}
.revealed-prize span {
	font-size: .8rem;
	font-weight: 900;
	letter-spacing: .18em;
}
@media (prefers-reduced-motion: reduce) {
	.ticket-cover { transition: none; }
}
</style>
