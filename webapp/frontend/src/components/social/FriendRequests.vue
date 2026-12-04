<script setup>
import { useI18n } from "vue-i18n";

defineProps({
  incoming: { type: Array, default: () => [] },
  outgoing: { type: Array, default: () => [] },
  busyUserId: { type: String, default: "" }
});

defineEmits(["accept", "cancel"]);

const { t } = useI18n();
</script>

<template>
  <section class="social-card">
    <h3>{{ t("friends.incoming") }} <span class="count-badge">{{ incoming.length }}</span></h3>
    <p v-if="incoming.length === 0" class="m-0 text-sm text-text-soft">{{ t("social.noIncoming") }}</p>
    <ul v-else class="m-0 grid list-none gap-2 p-0">
      <li v-for="item in incoming" :key="item.user.id" class="flex min-w-0 items-center justify-between gap-2 text-sm">
        <strong class="[overflow-wrap:anywhere]">{{ item.user.username }}</strong>
        <div class="flex flex-wrap gap-1">
          <button type="button" class="m-0 min-h-[30px] px-2 py-1 text-xs" :disabled="busyUserId === item.user.id" @click="$emit('accept', item.user)">{{ t("friends.accept") }}</button>
          <button type="button" class="btn-secondary m-0 min-h-[30px] bg-text-soft px-2 py-1 text-xs" :disabled="busyUserId === item.user.id" @click="$emit('cancel', item.user)">{{ t("friends.decline") }}</button>
        </div>
      </li>
    </ul>
    <h3 class="mt-[18px] border-t border-line pt-3">{{ t("friends.outgoing") }} <span class="count-badge">{{ outgoing.length }}</span></h3>
    <p v-if="outgoing.length === 0" class="m-0 text-sm text-text-soft">{{ t("social.noOutgoing") }}</p>
    <ul v-else class="m-0 grid list-none gap-2 p-0">
      <li v-for="item in outgoing" :key="item.user.id" class="flex min-w-0 items-center justify-between gap-2 text-sm">
        <span class="[overflow-wrap:anywhere]">{{ item.user.username }}</span>
        <button type="button" class="text-action" :disabled="busyUserId === item.user.id" @click="$emit('cancel', item.user)">{{ t("friends.cancel") }}</button>
      </li>
    </ul>
  </section>
</template>
