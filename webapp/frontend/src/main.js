import { createApp } from "vue";
import App from "./App.vue";
import router from "./router.js";
import i18n from "./i18n.js";
import "./themes.css";
import "./tailwind.css";
import "./theme.js";

createApp(App).use(router).use(i18n).mount("#app");

// A page restored from the browser cache by the Back button shows its old state (maybe logged in): reload it, so the router asks the server again
window.addEventListener("pageshow", (event) =>
{
	if (event.persisted)
		window.location.reload();
});
