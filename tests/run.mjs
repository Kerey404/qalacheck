import { spawn, fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const env = {
  ...process.env,
  NODE_ENV: 'test',
  NEXT_TELEMETRY_DISABLED: '1',
  QALACHECK_DEMO_MODE: 'true',
  QALACHECK_TEST_RUN: randomUUID(),
  NEXT_PUBLIC_SUPABASE_URL: '',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  TURNSTILE_SECRET_KEY: '',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '',
  NEXT_PUBLIC_APP_URL: '',
  QALACHECK_TRUST_PROXY: '',
  QALACHECK_PROXY_HOPS: '1',
};
async function run(args, vars = env) {
  const task = spawn(process.execPath, args, { env: vars, stdio: 'inherit', windowsHide: true });
  const [code] = await once(task, 'exit');
  if (code !== 0) throw new Error('Checks failed: ' + args.join(' '));
}
async function server(mode, checks) {
  const child = fork('tests/serve.mjs', [], { env: { ...env, NODE_ENV: mode }, windowsHide: true });
  const exited = once(child, 'exit');
  try {
    const port = await Promise.race([
      once(child, 'message').then(([p]) => p),
      exited.then(() => {
        throw new Error('Test server stopped');
      }),
    ]);
    const vars = { ...env, NODE_ENV: mode, TEST_ORIGIN: 'http://127.0.0.1:' + port };
    for (const files of checks)
      await run(
        ['--import', 'tsx', '--conditions=react-server', '--test', '--test-concurrency=1', ...files],
        vars,
      );
  } finally {
    if (child.connected) child.send('stop');
    const kill = setTimeout(() => child.kill(), 5000);
    await exited;
    clearTimeout(kill);
  }
}
await run([
  '--import',
  'tsx',
  '--conditions=react-server',
  '--test',
  'tests/postgis.test.mjs',
  'tests/resident.test.mjs',
  'tests/turnstile.test.mjs',
]);
await server('development', [['tests/map.test.mjs', 'tests/reports.test.mjs'], ['tests/hoa.test.mjs']]);
await run([require.resolve('next/dist/bin/next'), 'build'], { ...env, NODE_ENV: 'production' });
await server('production', [['tests/security.test.mjs']]);
