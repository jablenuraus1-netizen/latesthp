import dotenv from 'dotenv';
dotenv.config();
import http from 'http';
import { app } from './app';
import { initSocket } from './services/socket.service';
import { startCronJobs } from './services/cron.service';

const rawPort = Number(process.env.PORT ?? 3000);
const nginxPort = Number(process.env.NGINX_PORT ?? 0);
const port =
  Number.isFinite(rawPort) && rawPort > 0 && rawPort !== nginxPort
    ? rawPort
    : Number(process.env.DEFAULT_APP_PORT ?? 3000);
const host = '0.0.0.0';
const server = http.createServer(app);
initSocket(server);
try {
  startCronJobs();
} catch (err) {
  console.warn('[CRON] Skipped background jobs:', err instanceof Error ? err.message : err);
}

process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason);
});

server.listen(port, host, () => {
  console.log(`Hospital HMS listening on http://${host}:${port}`);
});
