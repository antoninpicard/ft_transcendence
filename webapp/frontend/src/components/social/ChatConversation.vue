<script setup>
import { ref, watch, nextTick } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps({
  friend: { type: Object, default: null },
  messages: { type: Array, default: () => [] },
  currentUserId: { type: String, default: "" },
  loading: { type: Boolean, default: false },
  sending: { type: Boolean, default: false }
});

const emit = defineEmits(["send"]);
const { t, locale } = useI18n();
const draft = ref("");
const messageList = ref(null);

watch(() => props.friend?.id, () => {
  draft.value = "";
});

watch(() => props.messages.length, async () => {
  await nextTick();
  if (messageList.value) messageList.value.scrollTop = messageList.value.scrollHeight;
});

function submit() {
  const body = draft.value.trim();
  if (!body || props.sending || !props.friend) return;
  emit("send", body);
  draft.value = "";
}

function formatTime(value) {
  return new Intl.DateTimeFormat(locale.value, { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
</script>

<template>
  <section class="flex min-h-[470px] min-w-0 flex-col rounded-[14px] border border-line bg-surface p-4 max-[520px]:min-h-[400px] max-[520px]:p-3">
    <header class="flex items-center justify-between gap-2.5 border-b border-line pb-3">
      <div>
        <h3 class="m-0 text-[1.05rem] text-text [overflow-wrap:anywhere]">{{ friend ? t('social.conversationWith', { name: friend.username }) : t('social.privateMessages') }}</h3>
        <p class="mt-1 mb-0 text-xs text-text-soft">{{ friend ? t('social.friendsOnly') : t('social.selectFriend') }}</p>
      </div>
      <span v-if="friend" class="text-xl" :title="t('social.lockTitle')">🔒</span>
    </header>

    <div v-if="!friend" class="m-auto text-center text-sm text-text-soft">{{ t("social.chooseFriend") }}</div>
    <template v-else>
      <div ref="messageList" class="flex max-h-[430px] min-h-[280px] flex-1 flex-col gap-2 overflow-y-auto px-[3px] py-3.5" aria-live="polite" :aria-label="t('social.historyLabel')">
        <p v-if="loading && messages.length === 0" class="m-auto text-center text-sm text-text-soft">{{ t("social.loadingMessages") }}</p>
        <p v-else-if="messages.length === 0" class="m-auto text-center text-sm text-text-soft">{{ t("social.noMessages") }}</p>
        <article
          v-for="message in messages"
          :key="message.id"
          class="max-w-[min(85%,520px)] border px-3 py-2 [overflow-wrap:anywhere]"
          :class="message.senderId === currentUserId
            ? 'self-end rounded-[12px_12px_3px_12px] border-line-strong bg-surface-soft'
            : 'self-start rounded-[12px_12px_12px_3px] border-line bg-surface-warm'"
        >
          <p class="m-0 whitespace-pre-wrap">{{ message.body }}</p>
          <time class="mt-1 block text-right text-[0.68rem] text-text-soft" :datetime="message.createdAt">{{ formatTime(message.createdAt) }}</time>
        </article>
      </div>
      <form class="flex items-end gap-2 border-t border-line pt-2.5 max-[520px]:flex-col max-[520px]:items-stretch" @submit.prevent="submit">
        <label class="sr-only" for="chat-message">{{ t("social.messageLabel") }}</label>
        <textarea
          id="chat-message"
          v-model="draft"
          class="min-w-0 flex-1 resize-y border-line p-2.5"
          rows="2"
          maxlength="2000"
          :placeholder="t('social.messagePlaceholder')"
          :disabled="sending"
          @keydown.enter.exact.prevent="submit"
        />
        <button type="submit" class="m-0 max-[520px]:self-end" :disabled="!draft.trim() || sending">
          {{ sending ? t("social.sending") : t("social.send") }}
        </button>
      </form>
      <p class="mt-2 mb-0 text-[0.7rem] text-text-soft">{{ t("social.footnote") }}</p>
    </template>
  </section>
</template>
