// Apply the saved theme before the first paint, so a dark theme does not flash light
// (src/theme.js does the same once the app runs, and keeps it in sync with the account).
// A separate file and not an inline script: the Content Security Policy (helmet) only allows
// scripts served by the site itself (script-src 'self').
try
{
	var theme = localStorage.getItem("clb-theme") || "auto";
	if (theme === "auto")
		theme = matchMedia("(prefers-color-scheme: dark)").matches ? "chocolat" : "biscuit";
	document.documentElement.dataset.theme = theme;
}
catch (e)
{
}
