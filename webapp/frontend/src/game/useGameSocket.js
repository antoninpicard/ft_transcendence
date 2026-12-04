// Game WebSocket (/ws/game): the server pushes the duel events on it, the page sends its
// progress. It reconnects by itself; every (re)connection calls onOpen, so the page can
// catch up on what it missed with GET /api/game/duels/current.
export function useGameSocket({ onOpen } = {})
{
	const handlers = new Map();
	let socket = null;
	let retryTimer = null;
	let retryDelay = 1000;
	let closed = false;

	function connect()
	{
		const protocol = window.location.protocol === "https:" ? "wss://" : "ws://";
		socket = new WebSocket(protocol + window.location.host + "/ws/game");
		socket.addEventListener("open", () =>
		{
			retryDelay = 1000;
			onOpen?.();
		});
		socket.addEventListener("message", (event) =>
		{
			let message;
			try
			{
				message = JSON.parse(event.data);
			}
			catch
			{
				return;
			}
			for (const handler of handlers.get(message.type) ?? [])
				handler(message);
		});
		socket.addEventListener("close", () =>
		{
			if (closed)
				return;
			retryTimer = setTimeout(connect, retryDelay);
			retryDelay = Math.min(retryDelay * 2, 10_000);
		});
	}

	function on(type, handler)
	{
		if (!handlers.has(type))
			handlers.set(type, []);
		handlers.get(type).push(handler);
	}

	function send(message)
	{
		if (socket?.readyState === WebSocket.OPEN)
			socket.send(JSON.stringify(message));
	}

	function open()
	{
		closed = false;
		connect();
	}

	function close()
	{
		closed = true;
		clearTimeout(retryTimer);
		socket?.close();
	}

	return { on, send, open, close };
}
