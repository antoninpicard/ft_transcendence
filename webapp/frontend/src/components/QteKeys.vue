<script setup>
// The key sequence to type: the done keys, the next one, the rest. Shared by solo and duels.
const props = defineProps({
	sequence: { type: Array, required: true },
	step: { type: Number, default: 0 }
});

// Tailwind colors of a key: green once typed, raised and highlighted for the next one, plain for the rest
function keyClass(index)
{
	if (index < props.step)
		return "border-success-border bg-success-bg text-success-text shadow-key-done";
	if (index === props.step)
		return "-translate-y-0.5 border-key-next-border bg-key-next-bg text-key-text shadow-key-next";
	return "border-key-border bg-key-bg text-key-text shadow-key";
}
</script>

<template>
	<div class="flex flex-wrap justify-center gap-2 max-[620px]:gap-[7px] max-[380px]:gap-1.5">
		<span
			v-for="(key, index) in sequence"
			:key="index"
			class="grid h-[42px] w-[38px] place-items-center rounded-[7px] border-2 text-base font-black max-[620px]:h-[38px] max-[620px]:w-[34px] max-[380px]:h-9 max-[380px]:w-[30px] max-[380px]:text-[0.9rem]"
			:class="keyClass(index)"
		>{{ key }}</span>
	</div>
</template>
