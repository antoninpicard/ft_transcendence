<script setup>
import { useI18n } from "vue-i18n";

defineProps({
  friends: { type: Array, default: () => [] },
  selectedFriendId: { type: String, default: "" }
});

defineEmits(["select", "remove"]);

const { t } = useI18n();
</script>

<template>
  <section class="social-card">
    <h3>{{ t("social.friends") }} <span class="social-count">{{ friends.length }}</span></h3>
    <p v-if="friends.length === 0" class="social-muted">{{ t("social.noFriends") }}</p>
    <ul v-else class="social-list">
      <li v-for="friendship in friends" :key="friendship.user.id">
        <button
          type="button"
          class="friend-choice"
          :class="{ 'is-active': selectedFriendId === friendship.user.id }"
          @click="$emit('select', friendship.user)"
        >
          <span class="friend-avatar">{{ friendship.user.username?.slice(0, 1).toUpperCase() }}</span>
          <span class="friend-name">{{ friendship.user.username }}</span>
        </button>
        <RouterLink class="text-action" :to="'/profile/' + friendship.user.id" :aria-label="t('social.viewProfile', { name: friendship.user.username })">{{ t("app.profile") }}</RouterLink>
        <button type="button" class="text-action" @click="$emit('remove', friendship.user)">{{ t("friends.remove") }}</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.social-card { min-width: 0; padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-solid); }
.social-card h3 { margin: 0 0 10px; color: var(--text); font-size: 1rem; }
.social-count { display: inline-grid; min-width: 22px; height: 22px; place-items: center; margin-left: 5px; border-radius: 20px; background: var(--surface-highlight); font-size: .75rem; }
.social-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.social-list li { display: flex; align-items: center; gap: 6px; min-width: 0; }
.friend-choice { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; margin: 0; padding: 7px; border: 1px solid transparent; background: transparent; box-shadow: none; color: var(--text); text-align: left; }
.friend-choice:hover, .friend-choice.is-active { border-color: var(--line); background: var(--surface-soft); color: var(--text); box-shadow: none; transform: none; }
.friend-avatar { display: grid; width: 30px; height: 30px; flex: 0 0 30px; place-items: center; border-radius: 50%; background: var(--surface-highlight); color: var(--text); }
.friend-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.text-action { min-height: 30px; margin: 0; padding: 4px 7px; border: 0; background: transparent; box-shadow: none; color: var(--danger); font-size: .75rem; }
.text-action:hover { background: transparent; box-shadow: none; color: var(--danger); transform: none; text-decoration: underline; }
.social-muted { margin: 0; color: var(--text-soft); font-size: .85rem; }
</style>