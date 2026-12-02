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
  <section class="chat-card">
    <header class="chat-heading">
      <div>
        <h3>{{ friend ? t('social.conversationWith', { name: friend.username }) : t('social.privateMessages') }}</h3>
        <p>{{ friend ? t('social.friendsOnly') : t('social.selectFriend') }}</p>
      </div>
      <span v-if="friend" class="chat-lock" :title="t('social.lockTitle')">🔒</span>
    </header>

    <div v-if="!friend" class="chat-empty">{{ t("social.chooseFriend") }}</div>
    <template v-else>
      <div ref="messageList" class="message-list" aria-live="polite" :aria-label="t('social.historyLabel')">
        <p v-if="loading && messages.length === 0" class="chat-hint">{{ t("social.loadingMessages") }}</p>
        <p v-else-if="messages.length === 0" class="chat-hint">{{ t("social.noMessages") }}</p>
        <article
          v-for="message in messages"
          :key="message.id"
          class="chat-message"
          :class="{ 'is-mine': message.senderId === currentUserId }"
        >
          <p>{{ message.body }}</p>
          <time :datetime="message.createdAt">{{ formatTime(message.createdAt) }}</time>
        </article>
      </div>
      <form class="chat-composer" @submit.prevent="submit">
        <label class="visually-hidden" for="chat-message">{{ t("social.messageLabel") }}</label>
        <textarea
          id="chat-message"
          v-model="draft"
          rows="2"
          maxlength="2000"
          :placeholder="t('social.messagePlaceholder')"
          :disabled="sending"
          @keydown.enter.exact.prevent="submit"
        />
        <button type="submit" :disabled="!draft.trim() || sending">
          {{ sending ? t("social.sending") : t("social.send") }}
        </button>
      </form>
      <p class="chat-footnote">{{ t("social.footnote") }}</p>
    </template>
  </section>
</template>

<style scoped>
.chat-card { display: flex; flex-direction: column; min-width: 0; min-height: 470px; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.chat-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.chat-heading h3 { margin: 0; color: var(--text); font-size: 1.05rem; overflow-wrap: anywhere; }
.chat-heading p { margin: 3px 0 0; color: var(--text-soft); font-size: .8rem; }
.chat-lock { font-size: 1.2rem; }
.message-list { display: flex; flex: 1; flex-direction: column; gap: 9px; min-height: 280px; max-height: 430px; overflow-y: auto; padding: 14px 3px; }
.chat-message { align-self: flex-start; max-width: min(85%, 520px); padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px 12px 12px 3px; background: var(--surface-warm); overflow-wrap: anywhere; }
.chat-message.is-mine { align-self: flex-end; border-color: var(--line-strong); border-radius: 12px 12px 3px 12px; background: var(--surface-soft); }
.chat-message p { margin: 0; white-space: pre-wrap; }
.chat-message time { display: block; margin-top: 4px; color: var(--text-soft); font-size: .68rem; text-align: right; }
.chat-hint, .chat-empty { margin: auto; color: var(--text-soft); font-size: .9rem; text-align: center; }
.chat-composer { display: flex; align-items: flex-end; gap: 8px; padding-top: 10px; border-top: 1px solid var(--line); }
.chat-composer textarea { flex: 1; min-width: 0; resize: vertical; padding: 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface-solid); color: var(--text); font: inherit; }
.chat-composer button { margin: 0; }
.chat-footnote { margin: 7px 0 0; color: var(--text-soft); font-size: .7rem; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
@media (max-width: 520px) { .chat-card { min-height: 400px; padding: 12px; } .chat-composer { flex-direction: column; align-items: stretch; } .chat-composer button { align-self: flex-end; } }
</style>