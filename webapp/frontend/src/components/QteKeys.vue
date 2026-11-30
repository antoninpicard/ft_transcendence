<script setup>
// The key sequence to type: the done keys, the next one, the rest. Shared by solo and duels.
defineProps({
	sequence: { type: Array, required: true },
	step: { type: Number, default: 0 }
});
</script>

<template>
	<div class="qte-sequence">
		<span
			v-for="(key, index) in sequence"
			:key="index"
			class="qte-key"
			:class="{ 'is-done': index < step, 'is-next': index === step }"
		>{{ key }}</span>
	</div>
</template>

<style scoped>
.qte-sequence {
	display: flex;
	justify-content: center;
	flex-wrap: wrap;
	gap: 8px;
}
.qte-key {
	display: grid;
	width: 38px;
	height: 42px;
	place-items: center;
	border: 2px solid var(--key-border);
	border-radius: 7px;
	background: var(--key-bg);
	color: var(--key-text);
	font-size: 1rem;
	font-weight: 900;
	box-shadow: 0 3px 0 var(--key-border);
}
.qte-key.is-next {
	border-color: var(--key-next-border);
	background: var(--key-next-bg);
	transform: translateY(-2px);
	box-shadow: 0 5px 0 var(--key-next-border);
}
.qte-key.is-done {
	border-color: var(--success-border);
	background: var(--success-bg);
	color: var(--success-text);
	box-shadow: 0 2px 0 var(--success-border);
}
</style>
