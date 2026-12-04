<script setup>
import { ref, computed, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { currentUser } from "../session.js";
import { request, errorMessage } from "../api.js";

// Profile page of a member (/profile/:id), styled with Tailwind CSS utility classes.
// Anyone logged in sees the username and the date of arrival; the page also shows the friendship
// with that member (the "relation" sent by GET /api/users/:id) and its action.
// On your own profile, a form changes your username and email.

// Same rules as the signup page and the API
const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const route = useRoute();
const { t, locale } = useI18n();

const user = ref(null);
const loadError = ref("");
const message = ref("");
const failed = ref(false);
const busy = ref(false);
const form = ref({ username: "", email: "" });

const relation = computed(() => user.value?.relation ?? "none");
const isMe = computed(() => relation.value === "self");
const memberSince = computed(() => new Date(user.value.createdAt).toLocaleDateString(locale.value, { dateStyle: "long" }));

// Load the member of the URL with the friendship ("self" on your own profile, which fills the edit form)
async function load(id)
{
	loadError.value = "";
	const response = await request("GET", "/api/users/" + encodeURIComponent(id));
	if (!response.ok)
	{
		loadError.value = errorMessage(response, "profile");
		return;
	}
	user.value = response.data;
	if (isMe.value)
		form.value = { username: currentUser.value.username, email: currentUser.value.email ?? "" };
}

// Show the result of an action: the success text, or the error of the failed request in its context
function say(response, successKey, context = "profile")
{
	failed.value = !response.ok;
	message.value = response.ok ? t(successKey) : errorMessage(response, context);
}

// First wrong field of the edit form, or "" when both are valid
function formError()
{
	if (!USERNAME_PATTERN.test(form.value.username.trim()))
		return t("signup.errors.username");
	if (!EMAIL_PATTERN.test(form.value.email.trim()) || form.value.email.trim().length > 254)
		return t("signup.errors.email");
	return "";
}

// Send a friend request, or accept the one this member sent
async function befriend()
{
	busy.value = true;
	const accepting = relation.value === "request-received";
	const url = accepting ? "/api/friends/requests/" + user.value.id + "/accept" : "/api/friends/requests";
	const response = await request("POST", url, accepting ? undefined : { userId: user.value.id });
	say(response, accepting ? "profile.acceptDone" : "profile.requestDone");
	await load(user.value.id);
	busy.value = false;
}

// Save the new username and email of your own account
async function save()
{
	const invalid = formError();
	if (invalid)
	{
		failed.value = true;
		message.value = invalid;
		return;
	}
	busy.value = true;
	const response = await request("PATCH", "/api/users/" + user.value.id, { username: form.value.username.trim(), email: form.value.email.trim() });
	if (response.ok)
	{
		currentUser.value = { ...currentUser.value, ...response.data };
		user.value = { ...user.value, username: response.data.username };
	}
	say(response, "profile.saved", "profileEdit");
	busy.value = false;
}

// Load again when the URL goes from one profile to another (the page stays mounted)
watch(() => route.params.id, (id) =>
{
	if (!id)
		return;
	user.value = null;
	message.value = "";
	load(id);
}, { immediate: true });
</script>

<template>
	<section class="mx-auto grid w-full max-w-2xl gap-5 rounded-2xl border border-line bg-surface p-6 shadow-lg sm:p-8">
		<p v-if="loadError" class="m-0 text-danger" role="alert">{{ loadError }}</p>
		<p v-else-if="!user" class="m-0 text-text-soft" role="status">{{ t("profile.loading") }}</p>

		<template v-else>
			<header class="flex flex-wrap items-center gap-4">
				<span class="grid size-20 shrink-0 place-items-center rounded-full bg-accent text-4xl font-bold text-on-accent" aria-hidden="true">
					{{ user.username.charAt(0).toUpperCase() }}
				</span>
				<div class="min-w-0">
					<p class="m-0 text-xs font-bold tracking-[0.16em] text-accent-strong uppercase">{{ t("profile.title") }}</p>
					<h1 class="m-0 text-3xl text-text [overflow-wrap:anywhere]">{{ user.username }}</h1>
					<p class="m-0 text-text-soft">{{ t("profile.memberSince", { date: memberSince }) }}</p>
				</div>
			</header>

			<div v-if="!isMe" class="flex flex-wrap items-center gap-3 rounded-xl bg-surface-soft p-4">
				<p class="m-0 flex-1 basis-60 text-text">
					<template v-if="relation === 'friends'">{{ t("profile.friend") }}</template>
					<template v-else-if="relation === 'request-sent'">{{ t("profile.requestSent") }}</template>
					<template v-else-if="relation === 'request-received'">{{ t("profile.requestReceived", { name: user.username }) }}</template>
					<template v-else>{{ t("profile.notFriend") }}</template>
				</p>
				<RouterLink v-if="relation === 'friends'" class="action-link" :to="{ path: '/duels', query: { adversaire: user.id } }">{{ t("profile.challenge") }}</RouterLink>
				<button v-else-if="relation === 'none'" type="button" class="m-0" :disabled="busy" @click="befriend">{{ t("profile.addFriend") }}</button>
				<button v-else-if="relation === 'request-received'" type="button" class="m-0" :disabled="busy" @click="befriend">{{ t("profile.accept") }}</button>
			</div>

			<form v-else class="grid gap-3" novalidate @submit.prevent="save">
				<p class="m-0 text-text-soft">{{ t("profile.mine") }}</p>
				<h2 class="m-0 text-xl text-text">{{ t("profile.editTitle") }}</h2>
				<label class="grid gap-1" for="profile-username">{{ t("profile.username") }}</label>
				<input id="profile-username" v-model="form.username" type="text" maxlength="20" autocomplete="username">
				<label class="grid gap-1" for="profile-email">{{ t("profile.email") }}</label>
				<input id="profile-email" v-model="form.email" type="email" maxlength="254" autocomplete="email">
				<button type="submit" class="justify-self-start" :disabled="busy">{{ busy ? t("profile.saving") : t("profile.save") }}</button>
			</form>

			<p v-if="message" class="m-0 rounded-lg p-3" :class="failed ? 'bg-surface-soft text-danger' : 'bg-success-bg text-success-text'" role="status" aria-live="polite">{{ message }}</p>
		</template>
	</section>
</template>
