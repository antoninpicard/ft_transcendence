<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { request, errorMessage } from "../api.js";

// Friends of the account: search a player by username, send, accept, decline or cancel a
// request, and remove a friend. The server holds every rule (routes /api/friends/...);
// after each action the lists are loaded again.
const SEARCH_DELAY_MS = 300;
const REFRESH_MS = 5000;

// Tailwind classes repeated in the four lists of the panel
const LIST = "m-0 list-none p-0";
const ROW = "flex flex-wrap items-center justify-between gap-2 border-t border-line-soft py-2";
const NAME = "text-text [overflow-wrap:anywhere]";
const ACTIONS = "flex flex-wrap items-center gap-2";
const SMALL = "m-0 min-h-9 px-3 py-1.5 text-sm";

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

// Load the lists, then again every 5 s so that a request or a new friend shows up without reloading the page
let refreshTimer = null;
onMounted(() =>
{
	load();
	refreshTimer = setInterval(() =>
	{
		if (pending.value.size === 0)
			load();
	}, REFRESH_MS);
});
onUnmounted(() =>
{
	clearTimeout(searchTimer);
	clearInterval(refreshTimer);
});
</script>

<template>
	<section id="amis" class="card mt-5 [&_h3]:mt-2.5 [&_h3]:mb-0 [&_h3]:text-base [&_h3]:text-text" aria-labelledby="friends-title">
		<h2 id="friends-title" class="m-0 text-accent-strong">{{ t("friends.title") }}</h2>

		<label class="grid gap-1.5 text-sm text-text-soft">
			<span>{{ t("friends.find") }}</span>
			<input v-model="query" type="search" maxlength="32" :placeholder="t('friends.placeholder')" autocomplete="off" @input="onSearchInput">
		</label>
		<p v-if="searching" class="m-0 text-sm text-text-soft">{{ t("friends.searching") }}</p>
		<ul v-else-if="query.trim()" :class="LIST">
			<li v-for="item in results" :key="item.user.id" :class="ROW">
				<RouterLink :to="'/profile/' + item.user.id"><strong :class="NAME">{{ item.user.username }}</strong></RouterLink>
				<span :class="ACTIONS">
					<span v-if="item.relation === 'friends'" class="text-sm font-bold text-text-soft">{{ t("friends.friendTag") }}</span>
					<button v-else-if="item.relation === 'none'" type="button" :class="SMALL" :disabled="pending.has(item.user.id)" @click="add(item.user)">{{ t("friends.add") }}</button>
					<button v-else-if="item.relation === 'request-received'" type="button" :class="SMALL" :disabled="pending.has(item.user.id)" @click="accept(item.user)">{{ t("friends.accept") }}</button>
					<button v-else type="button" class="btn-secondary" :class="SMALL" :disabled="pending.has(item.user.id)" @click="cancel(item.user)">{{ t("friends.cancelRequest") }}</button>
				</span>
			</li>
			<li v-if="!results.length" class="m-0 text-sm text-text-soft">{{ t("friends.noResult") }}</li>
		</ul>

		<p v-if="message" class="m-0 text-sm font-bold" :class="failed ? 'text-danger' : 'text-text-soft'" role="status">{{ message }}</p>

		<template v-if="incoming.length">
			<h3>{{ t("friends.incoming") }}</h3>
			<ul :class="LIST">
				<li v-for="item in incoming" :key="item.user.id" :class="ROW">
					<strong :class="NAME">{{ item.user.username }}</strong>
					<span :class="ACTIONS">
						<button type="button" :class="SMALL" :disabled="pending.has(item.user.id)" @click="accept(item.user)">{{ t("friends.accept") }}</button>
						<button type="button" class="btn-secondary" :class="SMALL" :disabled="pending.has(item.user.id)" @click="decline(item.user)">{{ t("friends.decline") }}</button>
					</span>
				</li>
			</ul>
		</template>

		<template v-if="outgoing.length">
			<h3>{{ t("friends.outgoing") }}</h3>
			<ul :class="LIST">
				<li v-for="item in outgoing" :key="item.user.id" :class="ROW">
					<strong :class="NAME">{{ item.user.username }}</strong>
					<span :class="ACTIONS">
						<button type="button" class="btn-secondary" :class="SMALL" :disabled="pending.has(item.user.id)" @click="cancel(item.user)">{{ t("friends.cancel") }}</button>
					</span>
				</li>
			</ul>
		</template>

		<h3>{{ t("friends.list", { count: friends.length }) }}</h3>
		<ul v-if="friends.length" :class="LIST">
			<li v-for="item in friends" :key="item.user.id" :class="ROW">
				<RouterLink :to="'/profile/' + item.user.id"><strong :class="NAME">{{ item.user.username }}</strong></RouterLink>
				<span :class="ACTIONS">
					<RouterLink class="action-link" :class="SMALL" :to="{ path: '/duels', query: { adversaire: item.user.id } }">{{ t("friends.challenge") }}</RouterLink>
					<button type="button" class="btn-secondary" :class="SMALL" :disabled="pending.has(item.user.id)" @click="remove(item.user)">{{ t("friends.remove") }}</button>
				</span>
			</li>
		</ul>
		<p v-else class="m-0 text-sm text-text-soft">{{ t("friends.empty") }}</p>
	</section>
</template>
