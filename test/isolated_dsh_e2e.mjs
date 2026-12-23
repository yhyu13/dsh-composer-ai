#!/usr/bin/env node
// Isolated real-DSH runner for dsh-composer-ai.
// Fresh temp DSH_HOME + workspace + copied credentials (never printed), real model, Playwright UI driver.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = path.resolve(HERE, '..')
const DRIVER = path.join(HERE, process.env.DSH_CAI_DRIVER || 'ui_e2e.py')
const DSH_CMD = process.env.DSH_E2E_CMD || 'C:/Users/yuhang/AppData/Local/Programs/DeepSeek Harness/resources/runtime/cli/bin/dsh.cmd'
const EVIDENCE_DIR = process.env.DSH_CAI_OUT || path.join(PLUGIN_DIR, 'evidence')
const SHOTS_DIR = path.join(EVIDENCE_DIR, 'screenshots')
const KEEP = process.env.DSH_E2E_KEEP === '1'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const redact = (s) => String(s || '').replace(/token=[A-Za-z0-9._~%+/-]+/g, 'token=[REDACTED]')

function dshSync(args, env, cwd, timeout = 180000) {
  const r = spawnSync('cmd.exe', ['/d', '/s', '/c', 'call', DSH_CMD, ...args], { cwd, env, encoding: 'utf8', timeout, windowsHide: true })
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}
async function waitFor(fn, timeoutMs, interval = 300) {
  const started = Date.now()
  for (;;) {
    try { const value = await fn(); if (value) return value } catch {}
    if (Date.now() - started > timeoutMs) return null
    await sleep(interval)
  }
}
function killTree(pid) {
  if (!pid) return
  try { spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 15000 }) } catch {}
}

async function main() {
  const startedAt = new Date()
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-composer-ai-e2e-'))
  const home = path.join(tempRoot, 'home')
  const work = path.join(tempRoot, 'work')
  const profileDir = path.join(home, 'profiles', 'e2e')
  for (const dir of [home, work, EVIDENCE_DIR, SHOTS_DIR]) fs.mkdirSync(dir, { recursive: true })
  const hostOut = path.join(tempRoot, 'host-out.log')
  const hostErr = path.join(tempRoot, 'host-err.log')
  const env = { ...process.env, DSH_HOME: home, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }
  delete env.DSH_COMPOSER_AI_STORE
  const steps = []
  const record = (id, ok, detail, extra) => {
    steps.push({ id, ok: !!ok, detail: String(detail), ...(extra === undefined ? {} : { extra }) })
    console.log((ok ? 'PASS ' : 'FAIL ') + id + ' :: ' + detail)
  }
  let launcher = null
  let report = null
  let hostUrl = null
  try {
    const copied = {}
    for (const name of ['.credentials.yaml', '.env']) {
      const src = path.join(os.homedir(), '.dsh', name)
      copied[name] = false
      if (fs.existsSync(src)) { try { fs.copyFileSync(src, path.join(home, name)); copied[name] = true } catch {} }
    }
    record('credentials-copied', copied['.credentials.yaml'], 'credentials copied into isolated DSH_HOME (contents not logged)', copied)
    const initRes = dshSync(['--profile', 'e2e', '--from-default-profile', 'web', '--dump-config'], env, work)
    record('profile-init', initRes.code === 0 && fs.existsSync(path.join(profileDir, 'package.json')), 'isolated e2e profile initialized from web template', { exitCode: initRes.code, stderrTail: redact(initRes.stderr.slice(-600)) })
    if (initRes.code !== 0) throw new Error('profile init failed: ' + redact(initRes.stderr.slice(-1200)))
    // The web template defaults to deepseek-official (API key), while this machine's desktop uses the signed-in
    // deepseek-account route. Mirror that model selection in the throw-away profile so real generation uses the available route.
    const patchPath = path.join(profileDir, 'cordis.patch.yml')
    const modelOverlay = ['', '- id: agent-default-model', "  name: '@deepseek-ai/dsh-agent-default-model'", '  config:', '    provider: deepseek-account', '    model: deepseek-flash', '    reasoningEffort: low', ''].join('\n')
    const basePatch = fs.readFileSync(patchPath, 'utf8').replace(/^\s*\[\]\s*$/m, '').trimEnd()
    fs.writeFileSync(patchPath, basePatch + '\n' + modelOverlay, 'utf8')
    record('model-overlay', true, 'isolated profile model set to deepseek-account/deepseek-flash/low (same as desktop)')
    const pkgPath = path.join(profileDir, 'package.json')
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    pkg.dependencies = pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}
    pkg.dependencies['dsh-composer-ai'] = 'file:' + PLUGIN_DIR.replace(/\\/g, '/')
    pkg.dsh = pkg.dsh && typeof pkg.dsh === 'object' ? pkg.dsh : {}
    pkg.dsh.profile = pkg.dsh.profile && typeof pkg.dsh.profile === 'object' ? pkg.dsh.profile : {}
    pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
    if (!pkg.dsh.profile.bundles.includes('dsh-composer-ai')) pkg.dsh.profile.bundles.push('dsh-composer-ai')
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
    fs.mkdirSync(path.join(profileDir, 'node_modules'), { recursive: true })
    const linkPath = path.join(profileDir, 'node_modules', 'dsh-composer-ai')
    try { fs.rmSync(linkPath, { recursive: true, force: true }) } catch {}
    fs.symlinkSync(PLUGIN_DIR, linkPath, process.platform === 'win32' ? 'junction' : 'dir')
    const dc = dshSync(['--profile', 'e2e', '--dump-config'], env, work)
    const configOk = dc.code === 0 && /dsh-composer-ai/.test(dc.stdout)
    record('plugin-installed', configOk, 'plugin linked into isolated profile and listed by --dump-config', { exitCode: dc.code, listed: configOk, stdoutTail: redact(dc.stdout.slice(-500)), stderrTail: redact(dc.stderr.slice(-1200)) })
    if (!configOk) throw new Error('plugin not in composed profile config')
    const wsId = crypto.randomUUID()
    const now = new Date().toISOString()
    const wsFile = path.join(home, 'storages', 'workspace.json')
    fs.mkdirSync(path.dirname(wsFile), { recursive: true })
    fs.writeFileSync(wsFile, JSON.stringify({
      unit: { name: 'workspace', version: 2 },
      global: { initialized: true, defaultWorkspaceId: wsId, workspaceIds: [wsId], archivedSessionIds: [], pinnedSessionIds: [] },
      tables: { workspaces: { [wsId]: { path: work, title: 'composer-ai-e2e', sessionIds: [], createdAt: now, updatedAt: now } } }
    }, null, 2) + '\n', 'utf8')
    record('workspace-fixture', true, 'isolated workspace registry created in temp work dir', { workspaceId: wsId })
    const outFd = fs.openSync(hostOut, 'w')
    const errFd = fs.openSync(hostErr, 'w')
    launcher = spawn('cmd.exe', ['/d', '/s', '/c', 'call', DSH_CMD, '--profile', 'e2e', '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: work, env, stdio: ['ignore', outFd, errFd], windowsHide: true })
    fs.closeSync(outFd); fs.closeSync(errFd)
    hostUrl = await waitFor(() => {
      const text = fs.existsSync(hostOut) ? fs.readFileSync(hostOut, 'utf8') : ''
      const match = /dsh web:\s*(https?:\/\/[^\s]+)/.exec(text)
      return match ? match[1] : null
    }, 90000)
    record('host-url', !!hostUrl, hostUrl ? 'dsh web printed tokenized URL' : 'no dsh web URL within 90s', hostUrl ? undefined : { stderrTail: redact(fs.readFileSync(hostErr, 'utf8').slice(-1400)) })
    if (!hostUrl) throw new Error('host URL timeout')
    const http = await waitFor(async () => { try { const r = await fetch(hostUrl, { redirect: 'manual' }); return r.status >= 200 && r.status < 500 } catch { return false } }, 20000, 400)
    record('host-http', !!http, 'tokenized host URL reachable')
    if (!http) throw new Error('host not reachable')
    const uiEnv = { ...process.env, PYTHONIOENCODING: 'utf-8', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', DSH_CAI_SHOTS: SHOTS_DIR, DSH_CAI_HOME: home }
    const py = spawnSync(process.env.DSH_E2E_PYTHON || 'python', [DRIVER, hostUrl, SHOTS_DIR], { encoding: 'utf8', timeout: 420000, env: uiEnv, maxBuffer: 8 * 1024 * 1024 })
    const lines = (py.stdout || '').split(/\r?\n/).filter(Boolean)
    const marker = lines.find((line) => line.startsWith('RESULT_JSON='))
    if (marker) { try { report = JSON.parse(marker.slice('RESULT_JSON='.length)) } catch (error) { report = { ok: false, parseError: String(error), checks: [] } } }
    record('ui-driver', py.status === 0 && report && report.ok, 'Playwright UI driver completed', { exitCode: py.status, stderrTail: redact((py.stderr || '').slice(-2000)), report })
    if (py.status !== 0) { console.log('--- UI STDOUT ---\n' + redact(py.stdout || '')); console.log('--- UI STDERR ---\n' + redact(py.stderr || '')) }
  } catch (error) {
    record('fatal', false, String(error && error.stack || error), { stderrTail: redact(fs.existsSync(hostErr) ? fs.readFileSync(hostErr, 'utf8').slice(-1800) : '') })
  } finally {
    killTree(launcher && launcher.pid)
    await sleep(700)
    if (KEEP) console.log('KEEP tempRoot=' + tempRoot)
    else { try { fs.rmSync(tempRoot, { recursive: true, force: true }) } catch {} }
    const okFinal = steps.length > 0 && steps.every((step) => step.ok) && !!(report && report.ok)
    const evidence = {
      version: 1, ok: okFinal, startedAt: startedAt.toISOString(), finishedAt: new Date().toISOString(), pluginDir: PLUGIN_DIR,
      hostUrl: hostUrl ? redact(hostUrl) : null,
      hostOutTail: redact(fs.existsSync(hostOut) ? fs.readFileSync(hostOut, 'utf8').slice(-2000) : ''),
      hostErrTail: redact(fs.existsSync(hostErr) ? fs.readFileSync(hostErr, 'utf8').slice(-2000) : ''),
      steps, ui: report,
    }
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'dsh-e2e.json'), JSON.stringify(evidence, null, 2) + '\n', 'utf8')
    console.log(JSON.stringify({ ok: okFinal, steps: steps.map((step) => ({ id: step.id, ok: step.ok })), uiOk: report && report.ok }))
    process.exitCode = okFinal ? 0 : 1
  }
}
main()
