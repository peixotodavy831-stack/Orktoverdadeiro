import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  PRODUCTION_DEPLOY_TARGET,
  STAGING_DEPLOY_TARGET,
  buildStagingDeployArgs,
  parseStagingDeploymentUrl,
  validateStagingDeployBoundary,
  validateStagingConfigs,
  verifyStagingDeployResult,
} from '../readiness/deploy-staging.mjs';

const projectLink = {
  projectId: STAGING_DEPLOY_TARGET.projectId,
  projectName: STAGING_DEPLOY_TARGET.projectName,
  orgId: STAGING_DEPLOY_TARGET.orgId,
};

const env = {
  ORKTO_STAGING_SUPABASE_REF: STAGING_DEPLOY_TARGET.supabaseRef,
  VITE_SUPABASE_URL: STAGING_DEPLOY_TARGET.supabaseUrl,
};

const configs = () => ['vercel.json', 'vercel.staging.json', 'vercel.production.json']
  .map(name => JSON.parse(readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8')));

test('accepts current runtime configuration with additional deny-only branch guards', () => {
  const values = configs();
  assert.equal(validateStagingConfigs(...values), true);
  values[0].git.deploymentEnabled['feat/another-isolated-test'] = false;
  assert.equal(validateStagingConfigs(...values), true);
});

test('fails closed for enabled, missing or malformed deployment guards and runtime drift', () => {
  const changes = [
    ([d]) => { d.git.deploymentEnabled['feat/unsafe'] = true; },
    ([d]) => { d.git.deploymentEnabled['feat/unsafe'] = 'false'; },
    ([d]) => { delete d.git.deploymentEnabled['production-readiness/*']; },
    ([d]) => { d.git.deploymentEnabled = []; },
    ([d]) => { d.git = null; },
    ([d]) => { d.git.otherSetting = true; },
    ([d]) => { d.functions['api/server.ts'].maxDuration = 300; },
    ([,,p]) => { p.functions['api/server.ts'].maxDuration = 60; },
    ([d]) => { d.rewrites[0].destination = '/different-server'; },
    ([d]) => { d.crons = []; },
    ([,s,p]) => { s.git.deploymentEnabled['production-readiness/*'] = true; p.git.deploymentEnabled['production-readiness/*'] = true; },
    ([,,p]) => { p.crons[0].path = '/different-job'; },
  ];
  for (const change of changes) {
    const values = configs();
    change(values);
    assert.equal(validateStagingConfigs(...values), false, change.toString());
  }
  assert.equal(validateStagingConfigs(null, {}, {}), false);
});

test('allows only the verified staging project and Supabase target', () => {
  assert.deepEqual(validateStagingDeployBoundary({ projectLink, env }), {
    allowed: true,
    reason: 'STAGING_TARGET_CONFIRMED',
  });
});

test('hard aborts when the linked project is production', () => {
  const result = validateStagingDeployBoundary({
    projectLink: {
      ...projectLink,
      projectId: PRODUCTION_DEPLOY_TARGET.projectId,
      projectName: PRODUCTION_DEPLOY_TARGET.projectName,
    },
    env,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'PRODUCTION_VERCEL_PROJECT_BLOCKED');
});

test('hard aborts when any supplied Supabase target names production', () => {
  const result = validateStagingDeployBoundary({
    projectLink,
    env: { ...env, SUPABASE_URL: `https://${PRODUCTION_DEPLOY_TARGET.supabaseRef}.supabase.co` },
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'PRODUCTION_SUPABASE_TARGET_BLOCKED');
});

test('hard aborts when a service-role key or fingerprint could reach Preview', () => {
  for (const elevated of [
    { SUPABASE_SERVICE_ROLE_KEY: 'synthetic-elevated-key' },
    { STAGING_SERVICE_ROLE_KEY_SHA256: 'a'.repeat(64) },
  ]) {
    assert.deepEqual(validateStagingDeployBoundary({ projectLink, env: { ...env, ...elevated } }), {
      allowed: false, reason: 'ELEVATED_PREVIEW_KEY_BLOCKED',
    });
  }
});

test('fails closed when required staging ref or URL is missing or unknown', () => {
  for (const unsafeEnv of [
    { VITE_SUPABASE_URL: STAGING_DEPLOY_TARGET.supabaseUrl },
    { ...env, ORKTO_STAGING_SUPABASE_REF: 'unknown-ref' },
    { ...env, VITE_SUPABASE_URL: 'https://unknown.supabase.co' },
  ]) {
    const result = validateStagingDeployBoundary({ projectLink, env: unsafeEnv });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'STAGING_SUPABASE_TARGET_NOT_CONFIRMED');
  }
});

test('rejects an unexpected Vercel project and a production deployment mode', () => {
  assert.equal(validateStagingDeployBoundary({
    projectLink,
    env: { ...env, VERCEL_PROJECT_ID: PRODUCTION_DEPLOY_TARGET.projectId },
  }).reason, 'PRODUCTION_VERCEL_PROJECT_BLOCKED');
  assert.equal(validateStagingDeployBoundary({
    projectLink,
    env: { ...env, VERCEL_ENV: 'production' },
  }).reason, 'PRODUCTION_VERCEL_ENV_BLOCKED');
});

test('rejects deploy flags and permits guard-only without invoking Vercel', () => {
  assert.equal(validateStagingDeployBoundary({ projectLink, env, args: ['--prod'] }).reason,
    'UNSUPPORTED_DEPLOY_ARGUMENT');
  assert.equal(validateStagingDeployBoundary({ projectLink, env, args: ['--guard-only'] }).allowed,
    true);
});

test('Google pilot mode pins only staging build/runtime configuration without accepting arbitrary deploy flags', () => {
  assert.equal(validateStagingDeployBoundary({projectLink,env,args:['--google-pilot']}).allowed,true);
  assert.equal(validateStagingDeployBoundary({projectLink:{...projectLink,projectId:PRODUCTION_DEPLOY_TARGET.projectId},env,args:['--google-pilot']}).allowed,false);
  const args=buildStagingDeployArgs('a'.repeat(40),true);
  assert.ok(args.includes('VITE_ORKTO_AUTH_MODE=google_pilot'));
  assert.ok(args.includes('ORKTO_AUTH_MODE=google_pilot'));
  assert.ok(args.includes('--target=preview'));
  assert.equal(args.includes('--prod'),false);
  assert.throws(()=>buildStagingDeployArgs('a'.repeat(40),'google_pilot'),/AUTH_MODE_INVALID/);
});

test('extracts one staging URL from CLI progress and rejects ambiguous or production URLs', () => {
  const stage = 'https://orkto-staging-5ee92qdyr-peixoto-s-projects1.vercel.app';
  assert.equal(parseStagingDeploymentUrl(`Building...\n${stage}\n`)?.origin, stage);
  assert.equal(parseStagingDeploymentUrl(`Production: ${stage} [READY]`)?.origin, stage);
  assert.equal(parseStagingDeploymentUrl(`https://orkto-123.vercel.app\n${stage}`)?.origin, stage);
  assert.equal(parseStagingDeploymentUrl(`${stage}\nhttps://orkto-staging-other.vercel.app`), null);
  assert.equal(parseStagingDeploymentUrl('https://orkto-production.vercel.app'), null);
});

test('Vercel Git integration disables automatic deployments for every readiness branch', () => {
  const configPath = fileURLToPath(new URL('../../vercel.json', import.meta.url));
  const config = JSON.parse(readFileSync(path.resolve(configPath), 'utf8'));
  assert.equal(config.git?.deploymentEnabled?.['production-readiness/*'], false);
});

test('CLI Preview excludes local environment and synthetic runner material', () => {
  const ignorePath = fileURLToPath(new URL('../../.vercelignore', import.meta.url));
  const ignore = readFileSync(ignorePath, 'utf8');
  assert.match(ignore, /^\.env\s*$/m);
  assert.match(ignore, /^\.tmp-\*\s*$/m);
  assert.match(ignore, /^supabase\/\.temp\/\s*$/m);
  const runner = readFileSync(fileURLToPath(new URL('../readiness/deploy-staging.mjs', import.meta.url)), 'utf8');
  assert.doesNotMatch(runner, /--prod|--target=production/);
  assert.match(runner, /'--target=preview'/);
  assert.match(runner, /validateStagingPreviewDeployment/);
  assert.match(runner, /timeout: 5 \* 60 \* 1000/);
  const defaultConfig=JSON.parse(readFileSync(fileURLToPath(new URL('../../vercel.json',import.meta.url)),'utf8'));
  const stagingConfig=JSON.parse(readFileSync(fileURLToPath(new URL('../../vercel.staging.json',import.meta.url)),'utf8'));
  const productionConfig=JSON.parse(readFileSync(fileURLToPath(new URL('../../vercel.production.json',import.meta.url)),'utf8'));
  // Isolated frontend branches add deny-only Git preview guards to the default
  // config. Build/runtime settings must still match staging exactly.
  assert.deepEqual(defaultConfig,{...stagingConfig,git:{...stagingConfig.git,deploymentEnabled:{
    ...stagingConfig.git.deploymentEnabled,'feat/orkto-radar-2027':false,'codex/orkto-mobile-ux-2027':false,'feat/orkto-intelligence-whatsapp-2027':false,'feat/orkto-product-excellence-2027':false,'feat/orkto-launch-2027':false,'codex/orkto-whatsapp-e2e':false,'feat/orkto-simplicity-revolution':false,'feat/orkto-ux-research-lab-2027':false,'feat/orkto-real-system-2027':false,
  }}});
  assert.equal(stagingConfig.buildCommand,'vite build && node scripts/render-public-url.mjs');
  assert.equal(defaultConfig.functions?.['api/server.ts']?.includeFiles,
    'supabase/functions/orkto-core-mutations/_shared/pilot-access.mjs');
  const {crons,...productionWithoutCrons}=productionConfig;
  assert.equal(stagingConfig.functions['api/server.ts'].maxDuration,60);
  assert.deepEqual(productionWithoutCrons,{...stagingConfig,functions:{...stagingConfig.functions,
    'api/server.ts':{...stagingConfig.functions['api/server.ts'],maxDuration:30}}});
  assert.equal(defaultConfig.crons,undefined);
  assert.deepEqual(productionConfig.crons,[{path:'/api/cron/automation-dispatch',schedule:'15 * * * *'}]);
});

test('CLI deploy pins project, Preview target, and the exact clean-checkout SHA', () => {
  const sha = 'a'.repeat(40);
  const args = buildStagingDeployArgs(sha);
  assert.deepEqual(args.slice(0, 7), [
    'deploy', '--yes', '--target=preview', '--project', STAGING_DEPLOY_TARGET.projectId,
    '--scope', STAGING_DEPLOY_TARGET.orgId,
  ]);
  assert.deepEqual(args.slice(args.indexOf('--meta'), args.indexOf('--meta') + 2),
    ['--meta', `githubCommitSha=${sha}`]);
  assert.throws(() => buildStagingDeployArgs('unknown'), /STAGING_SOURCE_SHA_INVALID/);
  assert.equal(args.includes('--prod'), false);
});

test('deploy result binds the inspected staging Preview to the expected SHA', () => {
  const sha = 'a'.repeat(40);
  const url = 'https://orkto-staging-test.vercel.app';
  const deployment = {
    projectId: STAGING_DEPLOY_TARGET.projectId,
    url: new URL(url).hostname,
    target: null,
    readyState: 'READY',
    meta: { githubCommitSha: sha },
  };
  assert.equal(verifyStagingDeployResult(url, deployment, [], sha).ok, true);
  assert.equal(verifyStagingDeployResult(url, deployment, [], 'b'.repeat(40)).code,
    'STAGING_PREVIEW_SHA_MISMATCH');
  assert.equal(verifyStagingDeployResult(url, deployment, [], undefined).code,
    'STAGING_PREVIEW_SHA_MISMATCH');
});
