// Runs every automated test (tests/*.test.ts via node:test + the Hermes adapter script).
// RESEND_API_KEY gets a dummy value when absent so e-mail-related code paths can be imported.
import { spawnSync } from 'node:child_process';

const env = { ...process.env };
if (!env.RESEND_API_KEY) env.RESEND_API_KEY = 're_test_dummy';

const steps = [
  ['tsx', '--test', 'tests/*.test.ts'],
  ['tsx', 'test-adapter-simple.ts'],
];

let failed = false;
for (const [bin, ...args] of steps) {
  const result = spawnSync(process.platform === 'win32' ? `${bin}.cmd` : bin, args, {
    stdio: 'inherit',
    env,
    shell: false,
    cwd: process.cwd(),
  });
  if (result.status !== 0) {
    failed = true;
    console.error(`\n[tests] FALHOU: ${bin} ${args.join(' ')} (status ${result.status ?? result.signal})`);
  }
}
process.exit(failed ? 1 : 0);
