const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

// Capture the whole command, including npm, migrations, and Node's fatal errors.
const child = spawn(process.argv[2], process.argv.slice(3), {
  detached: true,
  stdio: ['inherit', 'pipe', 'pipe'],
});

for (const [input, output] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
  createInterface({ input, crlfDelay: Infinity }).on('line', (line) => {
    output.write(`${new Date().toISOString()} ${line}\n`);
  });
}

// Supervisor must still be able to stop npm and all its descendants.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    try { process.kill(-child.pid, signal); } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  });
}

child.on('error', (error) => {
  process.stderr.write(`${new Date().toISOString()} ${error.message}\n`);
});

child.on('close', (code, signal) => {
  if (signal) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  } else {
    process.exitCode = code ?? 1;
  }
});
