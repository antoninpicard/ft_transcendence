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
    <label class="visually-hidden" for="member-search">{{ t("social.searchLabel") }}</label>
    <input
      id="member-search"
      :value="query"
      type="search"
      maxlength="20"
      :placeholder="t('social.searchPlaceholder')"
      @input="$emit('update:query', $event.target.value)"
    >
    <ul v-if="query.trim()" class="member-results">
      <li v-for="user in users" :key="user.id">
        <RouterLink :to="'/profile/' + user.id">{{ user.username }}</RouterLink>
        <button type="button" :disabled="busyUserId === user.id" @click="$emit('send-request', user)">{{ t("friends.add") }}</button>
      </li>
      <li v-if="users.length === 0 && !loading" class="empty-result">{{ t("social.noMember") }}</li>
    </ul>
    <p v-else class="social-muted">{{ t("social.typeHint") }}</p>
    <button v-if="hasMore && query.trim()" type="button" class="load-more" :disabled="loading" @click="$emit('load-more')">
      {{ loading ? t("social.loading") : t("social.loadMore") }}
    </button>
    <p v-if="loading" class="social-muted" role="status">{{ t("social.searchingMembers") }}</p>
  </section>
</template>

<style scoped>
.social-card { min-width: 0; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-solid); }
.social-card h3 { margin: 0 0 10px; color: var(--text); font-size: 1rem; }
.social-card input { min-height: 40px; font-size: .9rem; }
.member-results { display: grid; gap: 7px; max-height: 190px; overflow-y: auto; margin: 10px 0 0; padding: 0; list-style: none; }
.member-results li { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.member-results li span { overflow-wrap: anywhere; font-size: .87rem; }
.member-results button { min-height: 30px; margin: 0; padding: 4px 9px; font-size: .75rem; }
.empty-result, .social-muted { color: var(--text-soft); font-size: .85rem; }
.social-muted { margin: 9px 0 0; }
.load-more { width: 100%; min-height: 34px; margin-top: 8px; padding: 5px; font-size: .78rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
</style>