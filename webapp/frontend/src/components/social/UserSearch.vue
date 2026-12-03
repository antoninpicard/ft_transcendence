<script setup>
import { useI18n } from "vue-i18n";

defineProps({
  query: { type: String, default: "" },
  users: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  hasMore: { type: Boolean, default: false },
  busyUserId: { type: String, default: "" }
});

defineEmits(["update:query", "send-request", "load-more"]);

const { t } = useI18n();
</script>

<template>
  <section class="social-card">
    <h3>{{ t("social.addTitle") }}</h3>
    <label class="sr-only" for="member-search">{{ t("social.searchLabel") }}</label>
    <input
      id="member-search"
      class="min-h-10 text-sm"
      :value="query"
      type="search"
      maxlength="20"
      :placeholder="t('social.searchPlaceholder')"
      @input="$emit('update:query', $event.target.value)"
    >
    <ul v-if="query.trim()" class="mt-2.5 mb-0 grid max-h-[190px] list-none gap-1.5 overflow-y-auto p-0">
      <li v-for="user in users" :key="user.id" class="flex items-center justify-between gap-2">
        <RouterLink :to="'/profile/' + user.id">{{ user.username }}</RouterLink>
        <button type="button" class="m-0 min-h-[30px] px-2 py-1 text-xs" :disabled="busyUserId === user.id" @click="$emit('send-request', user)">{{ t("friends.add") }}</button>
      </li>
      <li v-if="users.length === 0 && !loading" class="text-sm text-text-soft">{{ t("social.noMember") }}</li>
    </ul>
    <p v-else class="mt-2 mb-0 text-sm text-text-soft">{{ t("social.typeHint") }}</p>
    <button v-if="hasMore && query.trim()" type="button" class="mt-2 min-h-[34px] w-full p-1 text-xs" :disabled="loading" @click="$emit('load-more')">
      {{ loading ? t("social.loading") : t("social.loadMore") }}
    </button>
    <p v-if="loading" class="mt-2 mb-0 text-sm text-text-soft" role="status">{{ t("social.searchingMembers") }}</p>
  </section>
</template>
