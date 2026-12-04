import i18n from "./i18n.js";

// HTTP status -> name of its message in the "errors" section of the translation files (0: server unreachable)
const STATUS_NAMES = {
	0: "unreachable",
	400: "invalid",
	401: "unauthorized",
	403: "forbidden",
	404: "notFound",
	409: "conflict",
	429: "tooMany",
	503: "unavailable"
};

// Call an API route and return { ok, status, data }: status 0 if the server is unreachable
export async function request(method, url, body)
{
	const options = { method };
	if (body !== undefined)
	{
		options.headers = { "Content-Type": "application/json" };
		options.body = JSON.stringify(body);
	}
	try
	{
		const response = await fetch(url, options);
		const data = await response.json().catch(() => ({}));
		return { ok: response.ok, status: response.status, data };
	}
	catch
	{
		return { ok: false, status: 0, data: {} };
	}
}

// Message of a failed request in the current language, from its HTTP status only (the API writes its own
// messages in French): errors.<context>.<name> if the page has its own text, else errors.<name>, else errors.unknown.
// Always a message, even for a WAF block (403 with an HTML page) or an unexpected status.
export function errorMessage(response, context)
{
	const { t, te } = i18n.global;
	const name = STATUS_NAMES[response.status];
	if (!name)
		return t("errors.unknown");
	const pageKey = "errors." + context + "." + name;
	if (te(pageKey))
		return t(pageKey);
	return t("errors." + name);
}

// True while a badge action waits for its badge: a second click must not cancel it
let badgeActionRunning = false;

// Sockets the page closed itself (page left): their closing is not a timeout
const stoppedSockets = new WeakSet();

// Open a WebSocket, start a badge action, and bind the socket to it with the returned code; { ignored: true } if one is already running
export async function startBadgeAction(startUrl, onMessage)
{
	if (badgeActionRunning)
		return { ok: false, ignored: true };
	badgeActionRunning = true;
	const wsProtocol = window.location.protocol === "https:" ? "wss://" : "ws://";
	const socket = new WebSocket(wsProtocol + window.location.host + "/ws");
	socket.addEventListener("close", () =>
	{
		badgeActionRunning = false;
	});

	await new Promise((resolve) =>
	{
		socket.addEventListener("open", resolve, { once: true });
		socket.addEventListener("close", resolve, { once: true });
	});
	if (socket.readyState !== WebSocket.OPEN)
		return { socket: null, ok: false, status: 0, data: {} };

	const response = await request("POST", startUrl);
	if (!response.ok)
	{
		socket.close();
		return { socket: null, ...response };
	}

	let answered = false;
	socket.send(JSON.stringify({ code: response.data.code }));
	socket.addEventListener("message", (event) =>
	{
		answered = true;
		onMessage(JSON.parse(event.data));
	});
	// The server closes the socket once the 10 seconds are over: tell the page when no badge was scanned
	socket.addEventListener("close", () =>
	{
		if (!answered && !stoppedSockets.has(socket))
			onMessage({ status: "expired" });
	});
	return { socket, ...response };
}

// Stop a badge action when the page is left, without showing the "time is up" message
export function stopBadgeAction(socket)
{
	if (!socket)
		return;
	stoppedSockets.add(socket);
	socket.close();
}
