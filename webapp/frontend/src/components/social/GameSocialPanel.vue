<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { currentUser } from "../../session.js";
import { request } from "../../api.js";
import FriendList from "./FriendList.vue";
import FriendRequests from "./FriendRequests.vue";
import UserSearch from "./UserSearch.vue";
import ChatConversation from "./ChatConversation.vue";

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
  const query = searchQuery.value.trim().toLocaleLowerCase("fr");
  if (!query) return [];

  return users.value.filter(user =>
    user.username.toLocaleLowerCase("fr").includes(query) &&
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
    throw new Error(friendResponse.error || "Impossible de charger les amis.");
  if (!requestResponse.ok)
    throw new Error(requestResponse.error || "Impossible de charger les demandes.");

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
    error.value = response.error || "Impossible de charger les membres.";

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
    error.value = response.error || "Impossible de charger la conversation.";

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
    error.value = response.error || "La demande n'a pas pu être envoyée.";
  else
    notice.value = response.data.status === "accepted" ? user.username + " est maintenant ton ami." : "Demande envoyée à " + user.username + ".";

  await refreshSocialData();
  busyUserId.value = "";
}

async function acceptRequest(user)
{
  busyUserId.value = user.id;
  error.value = "";

  const response = await request("POST", `/api/friends/requests/${user.id}/accept`);

  if (!response.ok)
    error.value = response.error || "Impossible d'accepter cette demande.";
  else
    notice.value = user.username + " a été ajouté à tes amis.";

  await refreshSocialData();
  busyUserId.value = "";
}

async function cancelRequest(user)
{
  busyUserId.value = user.id;
  error.value = "";

  const response = await request("DELETE", `/api/friends/requests/${user.id}`);

  if (!response.ok)
    error.value = response.error || "Impossible de supprimer cette demande.";
  else
    notice.value = "Demande supprimée.";

  await refreshSocialData();
  busyUserId.value = "";
}

async function removeFriend(user)
{
  if (!window.confirm(`Retirer ${user.username} de tes amis ?`)) return;

  busyUserId.value = user.id;
  error.value = "";

  const response = await request("DELETE", `/api/friends/${user.id}`);

  if (!response.ok)
    error.value = response.error || "Impossible de retirer cet ami.";
  else
    notice.value = user.username + " a été retiré de tes amis.";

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
    error.value = response.error || "Le message n'a pas pu être envoyé.";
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
  refreshTimer = window.setInterval(() =>
  {
    if (selectedFriend.value && !sending.value)
      loadConversation({ silent: true });
  }, 5000);
});

onUnmounted(() =>
{
  if (refreshTimer)
    window.clearInterval(refreshTimer);
});
</script>

<template>
  <section class="game-social">
    <header class="social-heading">
      <div>
        <p class="social-kicker">LA VIE DU CLUB</p>
        <h2>Amis &amp; messages</h2>
      </div>
    </header>

    <nav class="social-tabs" aria-label="Messagerie et amis">
      <button
        type="button"
        class="social-tab"
        :class="{ 'is-active': activeTab === 'chat' }"
        :aria-pressed="activeTab === 'chat'"
        @click="activeTab = 'chat'"
      >Chat</button>
      <button
        type="button"
        class="social-tab"
        :class="{ 'is-active': activeTab === 'friends' }"
        :aria-pressed="activeTab === 'friends'"
        @click="activeTab = 'friends'"
      >
        Amis
        <span v-if="incoming.length" class="social-tab-count">{{ incoming.length }}</span>
      </button>
    </nav>

    <p v-if="error" class="social-feedback is-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="social-feedback" role="status">{{ notice }}</p>

    <ChatConversation
      v-if="activeTab === 'chat'"
      :friend="selectedFriend"
      :messages="messages"
      :current-user-id="currentUser?.id || ''"
      :loading="loading"
      :sending="sending"
      @send="sendMessage"
    />

    <div v-else class="social-options-layout">
      <div class="social-options-heading">
        <div>
          <h3>Gestion des contacts</h3>
          <p>Retrouve tes amis et gère tes demandes.</p>
        </div>
        <button type="button" class="social-refresh" :disabled="loading" @click="refreshSocialData">Actualiser</button>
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

<style scoped>
.game-social { display: flex; flex-direction: column; gap: 12px; min-width: 0; min-height: 0; padding: 16px; border: 1px solid var(--line); border-radius: 18px; background: linear-gradient(145deg, var(--gradient-from), var(--gradient-to)); box-shadow: 0 10px 26px rgb(var(--shadow-rgb) / .07); }
.social-heading h2 { margin: 0; color: var(--text); font-size: clamp(1.2rem, 2vw, 1.55rem); }
.social-kicker { margin: 0 0 3px; color: var(--accent-strong); font-size: .7rem; font-weight: 700; letter-spacing: .16em; }
.social-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 5px; border: 1px solid var(--line); border-radius: 11px; background: var(--surface); }
.social-tab { display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 38px; margin: 0; padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; box-shadow: none; color: var(--text-soft); font-size: .88rem; }
.social-tab:hover { transform: none; background: var(--surface-soft); box-shadow: none; color: var(--text); }
.social-tab.is-active { border-color: var(--line); background: var(--surface-solid); box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / .08); color: var(--text); }
.social-tab-count { display: inline-grid; min-width: 19px; height: 19px; place-items: center; padding: 0 4px; border-radius: 20px; background: var(--accent); color: var(--on-accent); font-size: .68rem; }
.social-options-layout { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 12px; }
.social-options-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.social-options-heading h3 { margin: 0; color: var(--text); font-size: 1rem; }
.social-options-heading p { margin: 2px 0 0; color: var(--text-soft); font-size: .76rem; }
.social-refresh { flex: 0 0 auto; min-height: 32px; margin: 0; padding: 5px 9px; font-size: .75rem; }
.social-feedback { margin: 0; padding: 9px 12px; border-radius: 8px; background: var(--surface-highlight); color: var(--text-soft); font-size: .85rem; }
.social-feedback.is-error { background: var(--surface-highlight); color: var(--danger); }
@media (max-width: 520px)
{
  .game-social { padding: 13px; }
  .social-options-heading { align-items: flex-start; }
}
</style>
