import { createApp } from "vue";
import App from "./App.vue";
import router from "./router.js";
import i18n from "./i18n.js";
import "./themes.css";
import "./style.css";
import "./tailwind.css";
import "./theme.js";

createApp(App).use(router).use(i18n).mount("#app");
