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
    <h3>{{ t("social.friends") }} <span class="count-badge">{{ friends.length }}</span></h3>
    <p v-if="friends.length === 0" class="m-0 text-sm text-text-soft">{{ t("social.noFriends") }}</p>
    <ul v-else class="m-0 grid list-none gap-1 p-0">
      <li v-for="friendship in friends" :key="friendship.user.id" class="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          class="btn-plain flex min-w-0 flex-1 items-center gap-2 rounded-[10px] border p-[7px] text-left text-text hover:border-line hover:bg-surface-soft"
          :class="selectedFriendId === friendship.user.id ? 'border-line bg-surface-soft' : 'border-transparent'"
          @click="$emit('select', friendship.user)"
        >
          <span class="grid size-[30px] shrink-0 place-items-center rounded-full bg-surface-highlight text-text">{{ friendship.user.username?.slice(0, 1).toUpperCase() }}</span>
          <span class="truncate">{{ friendship.user.username }}</span>
        </button>
        <RouterLink class="text-action" :to="'/profile/' + friendship.user.id" :aria-label="t('social.viewProfile', { name: friendship.user.username })">{{ t("app.profile") }}</RouterLink>
        <button type="button" class="text-action" @click="$emit('remove', friendship.user)">{{ t("friends.remove") }}</button>
      </li>
    </ul>
  </section>
</template>
