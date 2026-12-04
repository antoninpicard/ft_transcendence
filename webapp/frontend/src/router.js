import { createRouter, createWebHistory } from "vue-router";
import { currentUser } from "./session.js";
import LoginView from "./views/LoginView.vue";
import TwoFactorView from "./views/TwoFactorView.vue";
import SignupView from "./views/SignupView.vue";
import HomeView from "./views/HomeView.vue";
import SettingsView from "./views/SettingsView.vue";
import GameView from "./views/GameView.vue";
import DuelView from "./views/DuelView.vue";
import ProfileView from "./views/ProfileView.vue";
import PrivacyView from "./views/PrivacyView.vue";
import TermsView from "./views/TermsView.vue";

const routes = [
	{ path: "/", redirect: "/login" },
	{ path: "/login", component: LoginView, meta: { title: "titles.login", guest: true } },
	{ path: "/login/2fa", component: TwoFactorView, meta: { title: "titles.twoFactor", guest: true } },
	{ path: "/signup", component: SignupView, meta: { title: "titles.signup", guest: true } },
	{ path: "/home", component: HomeView, meta: { title: "titles.home", auth: true } },
	{ path: "/settings", component: SettingsView, meta: { title: "titles.settings", auth: true } },
	{ path: "/game", component: GameView, meta: { title: "titles.game", auth: true } },
	{ path: "/duels", component: DuelView, meta: { title: "titles.duels", auth: true } },
	{ path: "/profile/:id", component: ProfileView, meta: { title: "titles.profile", auth: true } },
	{ path: "/privacy", component: PrivacyView, meta: { title: "titles.privacy" } },
	{ path: "/terms", component: TermsView, meta: { title: "titles.terms" } },
	{ path: "/:unknown(.*)", redirect: "/login" }
];

// A link with a #hash (like /home#amis) scrolls to that part of the page
const router = createRouter({
	history: createWebHistory(),
	routes,
	scrollBehavior: (to) => (to.hash ? { el: to.hash } : false)
});

// Ask the server who owns the session cookie: the account, or null if nobody is logged in (always a 200, so no error in the console)
async function fetchCurrentUser()
{
	try
	{
		const response = await fetch("/api/auth/session");
		if (!response.ok)
			return null;
		const data = await response.json();
		return data.user;
	}
	catch
	{
		return null;
	}
}

// Refresh the logged-in account, then keep guests out of "auth" pages and logged-in users out of "guest" pages
router.beforeEach(async (to) =>
{
	currentUser.value = await fetchCurrentUser();
	if (to.meta.auth && !currentUser.value)
		return "/login";
	if (to.meta.guest && currentUser.value)
		return "/home";
	return true;
});

export default router;
