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
    <h3>{{ t("friends.incoming") }} <span class="social-count">{{ incoming.length }}</span></h3>
    <p v-if="incoming.length === 0" class="social-muted">{{ t("social.noIncoming") }}</p>
    <ul v-else class="request-list">
      <li v-for="item in incoming" :key="item.user.id">
        <strong>{{ item.user.username }}</strong>
        <div class="request-actions">
          <button type="button" :disabled="busyUserId === item.user.id" @click="$emit('accept', item.user)">{{ t("friends.accept") }}</button>
          <button type="button" class="secondary-button" :disabled="busyUserId === item.user.id" @click="$emit('cancel', item.user)">{{ t("friends.decline") }}</button>
        </div>
      </li>
    </ul>
    <h3 class="outgoing-heading">{{ t("friends.outgoing") }} <span class="social-count">{{ outgoing.length }}</span></h3>
    <p v-if="outgoing.length === 0" class="social-muted">{{ t("social.noOutgoing") }}</p>
    <ul v-else class="request-list">
      <li v-for="item in outgoing" :key="item.user.id">
        <span>{{ item.user.username }}</span>
        <button type="button" class="text-action" :disabled="busyUserId === item.user.id" @click="$emit('cancel', item.user)">{{ t("friends.cancel") }}</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.social-card { min-width: 0; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-solid); }
.social-card h3 { margin: 0 0 10px; color: var(--text); font-size: 1rem; }
.social-count { display: inline-grid; min-width: 22px; height: 22px; place-items: center; margin-left: 5px; border-radius: 20px; background: var(--surface-highlight); font-size: .75rem; }
.outgoing-heading { margin-top: 18px !important; padding-top: 12px; border-top: 1px solid var(--line); }
.request-list { display: grid; gap: 9px; margin: 0; padding: 0; list-style: none; }
.request-list li { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; font-size: .88rem; }
.request-list li > strong, .request-list li > span { overflow-wrap: anywhere; }
.request-actions { display: flex; flex-wrap: wrap; gap: 5px; }
.request-actions button, .text-action { min-height: 30px; margin: 0; padding: 4px 8px; font-size: .75rem; }
.request-actions .secondary-button { background: var(--text-soft); }
.text-action { border: 0; background: transparent; box-shadow: none; color: var(--danger); }
.text-action:hover { background: transparent; box-shadow: none; color: var(--danger); transform: none; text-decoration: underline; }
.social-muted { margin: 0; color: var(--text-soft); font-size: .85rem; }
</style>