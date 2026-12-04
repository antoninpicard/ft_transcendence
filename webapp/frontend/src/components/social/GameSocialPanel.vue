<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { currentUser } from "../../session.js";
import { request, errorMessage } from "../../api.js";
import FriendList from "./FriendList.vue";
import FriendRequests from "./FriendRequests.vue";
import UserSearch from "./UserSearch.vue";
import ChatConversation from "./ChatConversation.vue";

// The two tabs of the panel; each one is also its translation key (social.chat, social.friends)
const TABS = ["chat", "friends"];

const { t, locale } = useI18n();
const friends = ref([]);
const incoming = ref([]);
const outgoing = ref([]);
const users = ref([]);
const usersTotal = ref(0);
const usersOffset = ref(0);
const searchQuery = ref("");
const selectedFriend = ref(null);
const activeTab = ref("chat");
const messages = ref([]);
const loading = ref(false);
const loadingUsers = ref(false);
const sending = ref(false);
const busyUserId = ref("");
const error = ref("");
const notice = ref("");
let refreshTimer;

const excludedUserIds = computed(() => new Set([
  currentUser.value?.id,
  ...friends.value.map(item => item.user.id),
  ...incoming.value.map(item => item.user.id),
  ...outgoing.value.map(item => item.user.id)
].filter(Boolean)));

const matchingUsers = computed(() =>
{
  const query = searchQuery.value.trim().toLocaleLowerCase(locale.value);
  if (!query) return [];

  return users.value.filter(user =>
    user.username.toLocaleLowerCase(locale.value).includes(query) &&
    !excludedUserIds.value.has(user.id)
  );
});

const hasMoreUsers = computed(() => usersOffset.value < usersTotal.value);

async function loadFriendsAndRequests()
{
  const [friendResponse, requestResponse] = await Promise.all([
    request("GET", "/api/friends"),
    request("GET", "/api/friends/requests")
  ]);

  if (!friendResponse.ok)
    throw new Error(errorMessage(friendResponse, "friends"));
  if (!requestResponse.ok)
    throw new Error(errorMessage(requestResponse, "friends"));

  friends.value = friendResponse.data.items || [];
  incoming.value = requestResponse.data.incoming || [];
  outgoing.value = requestResponse.data.outgoing || [];

  if (selectedFriend.value && !friends.value.some(item => item.user.id === selectedFriend.value.id))
  {
    selectedFriend.value = null;
    messages.value = [];
  }
}

async function loadUsers(reset = false)
{
  if (loadingUsers.value) return;

  loadingUsers.value = true;
  const offset = reset ? 0 : usersOffset.value;
  const response = await request("GET", `/api/users?limit=100&offset=${offset}`);

  if (response.ok)
  {
    users.value = reset ? response.data.items || [] : [...users.value, ...(response.data.items || [])];
    usersTotal.value = response.data.total || 0;
    usersOffset.value = offset + (response.data.items || []).length;
  }
  else
    error.value = errorMessage(response, "friends");

  loadingUsers.value = false;
}

async function loadConversation({ silent = false } = {})
{
  if (!selectedFriend.value) return;
  if (!silent) loading.value = true;

  const response = await request("GET", `/api/messages/${selectedFriend.value.id}?limit=50`);

  if (response.ok)
    messages.value = response.data.items || [];
  else if (!silent)
    error.value = errorMessage(response, "friends");

  if (!silent) loading.value = false;
}

async function selectFriend(friend)
{
  selectedFriend.value = friend;
  messages.value = [];
  error.value = "";
  activeTab.value = "chat";
  await loadConversation();
}

async function refreshSocialData()
{
  try
  {
    await loadFriendsAndRequests();
    if (selectedFriend.value) await loadConversation({ silent: true });
  }
  catch (err)
  {
    error.value = err.message;
  }
}

async function sendFriendRequest(user)
{
  busyUserId.value = user.id;
  error.value = "";
  notice.value = "";

  const response = await request("POST", "/api/friends/requests", { userId: user.id });

  if (!response.ok)
    error.value = errorMessage(response, "friends");
  else
    notice.value = t(response.data.status === "accepted" ? "friends.accepted" : "friends.sent", { name: user.username });

  await refreshSocialData();
  busyUserId.value = "";
}

async function acceptRequest(user)
{
  busyUserId.value = user.id;
  error.value = "";

  const response = await request("POST", `/api/friends/requests/${user.id}/accept`);

  if (!response.ok)
    error.value = errorMessage(response, "friends");
  else
    notice.value = t("friends.accepted", { name: user.username });

  await refreshSocialData();
  busyUserId.value = "";
}

async function cancelRequest(user)
{
  busyUserId.value = user.id;
  error.value = "";

  const response = await request("DELETE", `/api/friends/requests/${user.id}`);

  if (!response.ok)
    error.value = errorMessage(response, "friends");
  else
    notice.value = t("friends.requestDeleted");

  await refreshSocialData();
  busyUserId.value = "";
}

async function removeFriend(user)
{
  if (!window.confirm(t("friends.confirmRemove", { name: user.username }))) return;

  busyUserId.value = user.id;
  error.value = "";

  const response = await request("DELETE", `/api/friends/${user.id}`);

  if (!response.ok)
    error.value = errorMessage(response, "friends");
  else
    notice.value = t("friends.removed", { name: user.username });

  await refreshSocialData();
  busyUserId.value = "";
}

async function sendMessage(body)
{
  if (!selectedFriend.value || sending.value) return;

  sending.value = true;
  error.value = "";

  const response = await request("POST", `/api/messages/${selectedFriend.value.id}`, { body });

  if (!response.ok)
    error.value = errorMessage(response, "friends");
  else
    messages.value = [...messages.value, response.data];

  sending.value = false;
}

onMounted(async () =>
{
  loading.value = true;

  try
  {
    await Promise.all([loadFriendsAndRequests(), loadUsers(true)]);
  }
  catch (err)
  {
    error.value = err.message;
  }

  loading.value = false;
  // Every 5 s: new friends, new requests and new messages show up without clicking "Refresh"
  refreshTimer = window.setInterval(() =>
  {
    if (!sending.value && !busyUserId.value)
      refreshSocialData();
  }, 5000);
});

onUnmounted(() =>
{
  if (refreshTimer)
    window.clearInterval(refreshTimer);
});
</script>

<template>
  <section class="flex min-h-0 min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-linear-145 from-gradient-from to-gradient-to p-4 shadow-panel max-[520px]:p-[13px]">
    <header>
      <div>
        <p class="mt-0 mb-1 text-[0.7rem] font-bold tracking-[0.16em] text-accent-strong">{{ t("social.kicker") }}</p>
        <h2 class="m-0 text-[clamp(1.2rem,2vw,1.55rem)] text-text">{{ t("social.title") }}</h2>
      </div>
    </header>

    <nav class="grid grid-cols-2 gap-1.5 rounded-[11px] border border-line bg-surface p-[5px]" :aria-label="t('social.tabsLabel')">
      <button
        v-for="tab in TABS"
        :key="tab"
        type="button"
        class="btn-plain flex min-h-[38px] items-center justify-center gap-2 rounded-lg border px-2.5 py-[7px] text-sm"
        :class="activeTab === tab ? 'border-line bg-surface-solid text-text shadow-tab hover:bg-surface-solid hover:shadow-tab' : 'border-transparent text-text-soft hover:bg-surface-soft hover:text-text'"
        :aria-pressed="activeTab === tab"
        @click="activeTab = tab"
      >
        {{ t("social." + tab) }}
        <span v-if="tab === 'friends' && incoming.length" class="inline-grid h-[19px] min-w-[19px] place-items-center rounded-full bg-accent px-1 text-[0.68rem] text-on-accent">{{ incoming.length }}</span>
      </button>
    </nav>

    <p v-if="error" class="m-0 rounded-lg bg-surface-highlight px-3 py-2 text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="notice" class="m-0 rounded-lg bg-surface-highlight px-3 py-2 text-sm text-text-soft" role="status">{{ notice }}</p>

    <ChatConversation
      v-if="activeTab === 'chat'"
      :friend="selectedFriend"
      :messages="messages"
      :current-user-id="currentUser?.id || ''"
      :loading="loading"
      :sending="sending"
      @send="sendMessage"
    />

    <div v-else class="grid grid-cols-1 items-start gap-3">
      <div class="flex items-center justify-between gap-2 max-[520px]:items-start">
        <div>
          <h3 class="m-0 text-base text-text">{{ t("social.contactsTitle") }}</h3>
          <p class="mt-0.5 mb-0 text-xs text-text-soft">{{ t("social.contactsText") }}</p>
        </div>
        <button type="button" class="m-0 min-h-8 shrink-0 px-2 py-1 text-xs" :disabled="loading" @click="refreshSocialData">{{ t("social.refresh") }}</button>
      </div>
      <FriendList
        :friends="friends"
        :selected-friend-id="selectedFriend?.id"
        @select="selectFriend"
        @remove="removeFriend"
      />
      <FriendRequests
        :incoming="incoming"
        :outgoing="outgoing"
        :busy-user-id="busyUserId"
        @accept="acceptRequest"
        @cancel="cancelRequest"
      />
      <UserSearch
        v-model:query="searchQuery"
        :users="matchingUsers"
        :loading="loadingUsers"
        :has-more="hasMoreUsers"
        :busy-user-id="busyUserId"
        @send-request="sendFriendRequest"
        @load-more="loadUsers(false)"
      />
    </div>
  </section>
</template>
