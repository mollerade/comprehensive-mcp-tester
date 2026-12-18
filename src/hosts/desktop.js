/**
 * Desktop shell adapter (#27): wraps the local Node host on a free loopback
 * port, enforces single-instance locking, and closes cleanly on quit.
 */
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { createServer } from './node-server.js';

function listenLoopback(server, port) {
  return new Promise((resolve, reject) => {
    const onErr = (err) => {
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        server.listen(0, '127.0.0.1', () => resolve(server.address().port));
        return;
      }
      reject(err);
    };
    server.once('error', onErr);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onErr);
      resolve(server.address().port);
    });
  });
}

export async function startDesktopHost(opts = {}) {
  const lockPath = opts.lockPath || null;
  if (lockPath && existsSync(lockPath)) {
    throw new Error('Desktop host already running (single-instance lock exists)');
  }
  if (lockPath) writeFileSync(lockPath, String(process.pid));

  const server = createServer({ allowedOrigins: opts.allowedOrigins || '', allowedHosts: opts.allowedHosts || '' });
  const port = await listenLoopback(server, opts.port !== undefined ? opts.port : 8787);
  const url = 'http://127.0.0.1:' + port;

  async function quit() {
    await new Promise((resolve) => server.close(resolve));
    if (lockPath && existsSync(lockPath)) unlinkSync(lockPath);
  }

  return { port, url, server, quit };
}
