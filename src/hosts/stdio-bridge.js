/**
 * Local stdio MCP server bridge (#120): spawns a child process and exchanges
 * newline-delimited JSON-RPC messages over stdin/stdout. Local Node host only.
 */
import { spawn } from 'node:child_process';

export function createStdioBridge(command, args = [], opts = {}) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: opts.cwd });
  const pending = new Map();
  let buf = '';

  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id !== undefined && pending.has(msg.id)) {
          const resolve = pending.get(msg.id);
          pending.delete(msg.id);
          resolve(msg);
        }
      } catch { /* ignore non-JSON stdout noise */ }
    }
  });

  function send(msg, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      if (msg.id !== undefined) {
        const timer = setTimeout(() => { pending.delete(msg.id); reject(new Error('stdio timeout')); }, timeoutMs);
        pending.set(msg.id, (reply) => { clearTimeout(timer); resolve(reply); });
      }
      child.stdin.write(JSON.stringify(msg) + '\n');
      if (msg.id === undefined) resolve(null);
    });
  }

  function close() {
    for (const [, fn] of pending) fn({ error: { message: 'closed' } });
    pending.clear();
    child.kill();
  }

  return { send, close, pid: child.pid };
}
