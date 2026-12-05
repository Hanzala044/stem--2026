import { createHmac, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const state = new URL('../.local-supabase/', import.meta.url);
const [command, argument] = process.argv.slice(2);
const stack = ['supabase', 'stack'];
const stackName = ['--stack', 'code-heist'];
const stackOptions = ['--runtime', 'native', '--exclude', 'storage,functions,studio,mail,analytics,pooler', '--eager'];

function run(args, { env = process.env, capture = false } = {}) {
  const result = Bun.spawnSync(args, {
    cwd: root, env,
    stdout: capture ? 'pipe' : 'inherit',
    stderr: capture ? 'pipe' : 'inherit',
    stdin: 'inherit',
  });
  if (!result.success) {
    const details = capture ? result.stderr.toString().trim() : '';
    throw new Error(details || `${args[0]} ${args[1]} failed (exit ${result.exitCode}).`);
  }
  return capture ? result.stdout.toString().trim() : undefined;
}

async function credentials() {
  await mkdir(state, { recursive: true, mode: 0o700 });
  async function saveOnce(name, create) {
    const file = new URL(name, state);
    try {
      await access(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      try {
        await writeFile(file, create(), { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    return file;
  }
  const file = await saveOnce('jwt-secret', () => randomBytes(48).toString('hex'));
  const signingFile = await saveOnce('signing-keys.json', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    return JSON.stringify([{
      ...privateKey.export({ format: 'jwk' }), kid: randomUUID(), alg: 'ES256',
      use: 'sig', key_ops: ['sign', 'verify'], ext: true,
    }]);
  });
  const secret = (await readFile(file, 'utf8')).trim();
  if (secret.length < 32) throw new Error('The local Supabase signing key is missing or invalid.');
  const [signingKey] = JSON.parse(await readFile(signingFile, 'utf8'));
  const privateKey = createPrivateKey({ key: signingKey, format: 'jwk' });

  function apiToken(role) {
    const header = Buffer.from(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: signingKey.kid })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ iss: 'supabase', role, exp: 4102444800 })).toString('base64url');
    const content = `${header}.${payload}`;
    const signature = sign('sha256', Buffer.from(content), { key: privateKey, dsaEncoding: 'ieee-p1363' });
    return `${content}.${signature.toString('base64url')}`;
  }
  const tokensFile = await saveOnce('api-tokens.json', () => JSON.stringify({
    anon: apiToken('anon'), serviceRole: apiToken('service_role'),
  }));
  const tokens = JSON.parse(await readFile(tokensFile, 'utf8'));

  return {
    ...process.env,
    SUPABASE_TELEMETRY_DISABLED: '1',
    SUPABASE_NO_UPDATE_NOTIFIER: '1',
    SUPABASE_HOME: fileURLToPath(new URL('cli/', state)),
    CODE_HEIST_JWT_SECRET: secret,
    CODE_HEIST_ANON_KEY: tokens.anon,
    CODE_HEIST_SERVICE_ROLE_KEY: tokens.serviceRole,
    CODE_HEIST_PUBLISHABLE_KEY: 'sb_publishable_' + createHmac('sha256', secret).update('publishable').digest('base64url'),
    CODE_HEIST_SECRET_KEY: 'sb_secret_' + createHmac('sha256', secret).update('secret').digest('base64url'),
  };
}

function connectionFrom(output) {
  const result = JSON.parse(output);
  const connection = result.env ?? result;
  if (!connection?.API_URL || new URL(connection.API_URL).hostname !== '127.0.0.1'
      || !connection.ANON_KEY || !connection.SERVICE_ROLE_KEY) {
    throw new Error('Supabase did not return its local API address and keys.');
  }
  return connection;
}

function startDatabase(env) {
  console.log('Starting local Supabase…');
  return connectionFrom(run([
    ...stack, 'start', ...stackName, ...stackOptions, '--output-format', 'json',
    ...(command === 'start' ? ['--frozen'] : []),
  ], { env, capture: true }));
}

async function verifyDatabase({ API_URL: gateway, ANON_KEY: anonKey }) {
  const response = await fetch(`${gateway}/rest/v1/batches?select=id&limit=1`, {
    headers: { apikey: anonKey, authorization: `Bearer ${anonKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Local database check returned HTTP ${response.status}. Run bun run local:stop, then bun run local:setup.`);
  }
}

async function createAdmin({ API_URL: gateway, SERVICE_ROLE_KEY: key }, email) {
  const password = randomBytes(20).toString('base64url');
  const response = await fetch(`${gateway}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true }),
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.msg ?? result.message ?? `Admin creation returned HTTP ${response.status}.`);
  console.log(`Local admin created. Save this generated password before closing the terminal.\nEmail: ${email}\nPassword: ${password}`);
}

try {
  if (!['setup', 'start', 'admin', 'stop'].includes(command)
      || (command === 'start' && argument && argument !== '--lan')
      || (command === 'admin' && !argument?.includes('@'))) {
    throw new Error('Usage: bun run local:setup | local:start [--lan] | local:admin EMAIL | local:stop');
  }
  const env = await credentials();
  if (command === 'stop') {
    run([...stack, 'stop', ...stackName], { env });
  } else if (command === 'admin') {
    const connection = connectionFrom(run([...stack, 'status', ...stackName, '--env', '--output-format', 'json'], { env, capture: true }));
    await createAdmin(connection, argument);
  } else {
    if (command === 'start') {
      await access(new URL('../dist/local-config-ready', import.meta.url)).catch(() => {
        throw new Error('Run bun run local:setup to build the offline app first.');
      });
    }
    const connection = startDatabase(env);
    if (command === 'setup') {
      run(['supabase', 'migration', 'up', ...stackName], { env });
      await verifyDatabase(connection);
      run(['bun', 'run', 'build', '--mode', 'offline', '--logLevel', 'warn']);
      await writeFile(new URL('../dist/local-config-ready', import.meta.url), '');
      console.log('Setup complete. Run bun run local:start or add --lan to share with lab devices.');
    } else {
      await verifyDatabase(connection);
      run(['node', 'scripts/local-server.mjs', ...(argument ? [argument] : [])], {
        env: { ...process.env, CODE_HEIST_ANON_KEY: connection.ANON_KEY, CODE_HEIST_GATEWAY: connection.API_URL },
      });
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
