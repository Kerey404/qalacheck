import next from 'next';
import { createServer } from 'node:http';
const dev = process.env.NODE_ENV === 'development';
const app = next({ dev, hostname: '127.0.0.1', dir: process.cwd() });
await app.prepare();
const server = createServer(app.getRequestHandler());
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
process.once('message', async () => {
  server.close();
  server.closeAllConnections();
  await app.close();
  process.exit(0);
});
