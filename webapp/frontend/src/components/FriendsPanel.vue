<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { request, errorMessage } from "../api.js";

// Friends of the account: search a player by username, send, accept, decline or cancel a
// request, and remove a friend. The server holds every rule (routes /api/friends/...);
// after each action the lists are loaded again.
const SEARCH_DELAY_MS = 300;

const { t } = useI18n();

const friends = ref([]);
const incoming = ref([]);
const outgoing = ref([]);
const query = ref("");
const results = ref([]);
const searching = ref(false);
const message = ref("");
const failed = ref(false);
const pending = ref(new Set());

let searchTimer = null;
let searchNumber = 0;

async function load()
{
	const [list, requests] = await Promise.all([request("GET", "/api/friends"), request("GET", "/api/friends/requests")]);
	if (list.ok)
		friends.value = list.data.items;
	if (requests.ok)
	{
		incoming.value = requests.data.incoming;
		outgoing.value = requests.data.outgoing;
	}
	if (!list.ok || !requests.ok)
		say(errorMessage(list.ok ? requests : list, "friends"), true);
}

function say(text, isError)
{
	message.value = text;
	failed.value = isError;
}

// Waits for a pause in the typing; an answer to an older search is ignored
function onSearchInput()
{
	clearTimeout(searchTimer);
	if (!query.value.trim())
	{
		results.value = [];
		searching.value = false;
		return;
	}
	searching.value = true;
	searchTimer = setTimeout(search, SEARCH_DELAY_MS);
}

async function search()
{
	const text = query.value.trim();
	if (!text)
		return;
	const current = ++searchNumber;
	const response = await request("GET", "/api/friends/search?q=" + encodeURIComponent(text));
	if (current !== searchNumber)
		return;
	searching.value = false;
	if (!response.ok)
		return say(errorMessage(response, "friends"), true);
	results.value = response.data.items;
}

// Runs one action on a user; the button stays disabled until the server answers
async function act(userId, method, url, body, success)
{
	pending.value = new Set(pending.value).add(userId);
	const response = await request(method, url, body);
	const next = new Set(pending.value);
	next.delete(userId);
	pending.value = next;
	if (!response.ok)
		say(errorMessage(response, "friends"), true);
	else
		say(success, false);
	await load();
	if (query.value.trim())
		search();
}

const add = (user) =>
	act(user.id, "POST", "/api/friends/requests", { userId: user.id }, t("friends.sent", { name: user.username }));
const accept = (user) =>
	act(user.id, "POST", "/api/friends/requests/" + user.id + "/accept", undefined, t("friends.accepted", { name: user.username }));
const decline = (user) =>
	act(user.id, "DELETE", "/api/friends/requests/" + user.id, undefined, t("friends.declined", { name: user.username }));
const cancel = (user) =>
	act(user.id, "DELETE", "/api/friends/requests/" + user.id, undefined, t("friends.cancelled", { name: user.username }));

function remove(user)
{
	if (!window.confirm(t("friends.confirmRemove", { name: user.username })))
		return;
	act(user.id, "DELETE", "/api/friends/" + user.id, undefined, t("friends.removed", { name: user.username }));
}

onMounted(load);
onUnmounted(() => clearTimeout(searchTimer));
</script>

<template>
	<section id="amis" class="home-card friends-panel" aria-labelledby="friends-title">
		<h2 id="friends-title">{{ t("friends.title") }}</h2>

		<label class="friends-search">
			<span>{{ t("friends.find") }}</span>
			<input v-model="query" type="search" maxlength="32" :placeholder="t('friends.placeholder')" autocomplete="off" @input="onSearchInput">
		</label>
		<p v-if="searching" class="friends-empty">{{ t("friends.searching") }}</p>
		<ul v-else-if="query.trim()" class="friends-list">
			<li v-for="item in results" :key="item.user.id">
				<RouterLink :to="'/profile/' + item.user.id"><strong>{{ item.user.username }}</strong></RouterLink>
				<span class="friends-actions">
					<span v-if="item.relation === 'friends'" class="friends-tag">{{ t("friends.friendTag") }}</span>
					<button v-else-if="item.relation === 'none'" type="button" :disabled="pending.has(item.user.id)" @click="add(item.user)">{{ t("friends.add") }}</button>
					<button v-else-if="item.relation === 'request-received'" type="button" :disabled="pending.has(item.user.id)" @click="accept(item.user)">{{ t("friends.accept") }}</button>
					<button v-else type="button" class="secondary-button" :disabled="pending.has(item.user.id)" @click="cancel(item.user)">{{ t("friends.cancelRequest") }}</button>
				</span>
			</li>
			<li v-if="!results.length" class="friends-empty">{{ t("friends.noResult") }}</li>
		</ul>

		<p v-if="message" class="friends-message" :class="{ 'has-error': failed }" role="status">{{ message }}</p>

		<template v-if="incoming.length">
			<h3>{{ t("friends.incoming") }}</h3>
			<ul class="friends-list">
				<li v-for="item in incoming" :key="item.user.id">
					<strong>{{ item.user.username }}</strong>
					<span class="friends-actions">
						<button type="button" :disabled="pending.has(item.user.id)" @click="accept(item.user)">{{ t("friends.accept") }}</button>
						<button type="button" class="secondary-button" :disabled="pending.has(item.user.id)" @click="decline(item.user)">{{ t("friends.decline") }}</button>
					</span>
				</li>
			</ul>
		</template>

		<template v-if="outgoing.length">
			<h3>{{ t("friends.outgoing") }}</h3>
			<ul class="friends-list">
				<li v-for="item in outgoing" :key="item.user.id">
					<strong>{{ item.user.username }}</strong>
					<span class="friends-actions">
						<button type="button" class="secondary-button" :disabled="pending.has(item.user.id)" @click="cancel(item.user)">{{ t("friends.cancel") }}</button>
					</span>
				</li>
			</ul>
		</template>

		<h3>{{ t("friends.list", { count: friends.length }) }}</h3>
		<ul v-if="friends.length" class="friends-list">
			<li v-for="item in friends" :key="item.user.id">
				<RouterLink :to="'/profile/' + item.user.id"><strong>{{ item.user.username }}</strong></RouterLink>
				<span class="friends-actions">
					<RouterLink class="action-link" :to="{ path: '/duels', query: { adversaire: item.user.id } }">{{ t("friends.challenge") }}</RouterLink>
					<button type="button" class="secondary-button" :disabled="pending.has(item.user.id)" @click="remove(item.user)">{{ t("friends.remove") }}</button>
				</span>
			</li>
		</ul>
		<p v-else class="friends-empty">{{ t("friends.empty") }}</p>
	</section>
</template>

<style scoped>
.friends-panel {
	margin-top: 20px;
}
.friends-panel h3 {
	margin: 10px 0 0;
	color: var(--text);
	font-size: 1rem;
}
.friends-search {
	display: grid;
	gap: 6px;
	color: var(--text-soft);
	font-size: .9rem;
}
.friends-list {
	margin: 0;
	padding: 0;
	list-style: none;
}
.friends-list li {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 8px 0;
	border-top: 1px solid var(--line-soft);
}
.friends-list strong {
	color: var(--text);
	overflow-wrap: anywhere;
}
.friends-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}
.friends-actions button,
.friends-actions .action-link {
	min-height: 36px;
	margin: 0;
	padding: 6px 12px;
	font-size: .85rem;
}
.friends-tag {
	color: var(--text-soft);
	font-size: .85rem;
	font-weight: 700;
}
.friends-empty {
	margin: 0;
	color: var(--text-soft);
	font-size: .9rem;
}
.friends-message {
	margin: 0;
	color: var(--text-soft);
	font-size: .9rem;
	font-weight: 700;
}
.friends-message.has-error {
	color: var(--danger);
}
</style>
