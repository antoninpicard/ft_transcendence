// One 'upgrade' listener per HTTP server, routing each WebSocket path to its handler.
// Two WebSocketServers attached with { server } would each reject the other's path.
const tables = new WeakMap();

function pathnameOf(url = '') {
  const index = url.indexOf('?');
  return index === -1 ? url : url.slice(0, index);
}

export function routeUpgrade(server, path, handler) {
  let table = tables.get(server);
  if (!table) {
    table = new Map();
    tables.set(server, table);
    server.on('upgrade', (req, socket, head) => {
      const route = table.get(pathnameOf(req.url));
      if (route) return route(req, socket, head);
      socket.on('error', () => {});
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    });
  }
  table.set(path, handler);
  return () => table.delete(path);
}
