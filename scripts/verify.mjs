#!/usr/bin/env node
// Acceptance verifier: runs syntax checks + unit tests, then audits the recorded isolated real-DSH E2E evidence.
// Usage: node scripts/verify.mjs [--negative]. --negative injects one failing check and MUST exit 1.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NEGATIVE = process.argv.includes('--negative')
const checks = []
function add(id, ok, detail, evidence) {
  checks.push({ id, status: ok ? 'pass' : 'fail', detail: String(detail), ...(evidence === undefined ? {} : { evidence }) })
  console.log((ok ? 'PASS ' : 'FAIL ') + id + ' :: ' + detail)
}
function npmRun(script) {
  const args = ['run', script]
  const result = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], { cwd: ROOT, encoding: 'utf8', timeout: 180000, windowsHide: true })
    : spawnSync('npm', args, { cwd: ROOT, encoding: 'utf8', timeout: 180000 })
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' }
}

const checkRun = npmRun('check')
add('syntax-check', checkRun.status === 0, 'node --check lib/index.js && node --check lib/client.js', { exitCode: checkRun.status, stderr: checkRun.stderr.slice(-800) })
const unitRun = npmRun('test')
const passMatch = /# pass (\d+)/.exec(unitRun.stdout)
const failMatch = /# fail (\d+)/.exec(unitRun.stdout)
add('unit-tests', unitRun.status === 0 && Number(failMatch && failMatch[1] || 0) === 0, 'host + client Node tests', { exitCode: unitRun.status, passed: Number(passMatch && passMatch[1] || 0), failed: Number(failMatch && failMatch[1] || 0), tail: unitRun.stdout.slice(-1200) })

const host = fs.readFileSync(path.join(ROOT, 'lib', 'index.js'), 'utf8')
const client = fs.readFileSync(path.join(ROOT, 'lib', 'client.js'), 'utf8')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const markers = {
  revisionGuard: host.includes('expectedRevision') && host.includes('composer-ai/conflict'),
  ownerOnlyStore: host.includes("'wx', 0o600") && host.includes('storage-too-large') && host.includes('storage-invalid'),
  boundedGeneration: host.includes('AbortSignal.timeout') && host.includes('composer-ai/rate-limited') && host.includes('composer-ai/output-too-long'),
  windowsAcl: host.includes('icacls.exe') && host.includes('/inheritance:r') && host.includes('/save') && host.includes('composer-ai/storage-acl') && host.includes('verifyWindowsAcl') && host.includes('isAcceptableUserSid') && host.includes('unexpected trustee or rights'),
  clientRpc: client.includes('connection.rpc.call') && client.includes('expectedRevision'),
  threeWayMerge: client.includes('function mergeSettings') && client.includes('无法自动合并'),
  officialSlots: client.includes("name: 'conversation.input.dock'") && client.includes("name: 'settings.section'"),
  reviewUi: client.includes('data-dsh-cai-review-apply') && client.includes('data-dsh-cai-review-discard'),
  promptRefactor: host.includes('不是聊天助手') && host.includes('批判性思维') && host.includes('looksLikeAssistantReply') && host.includes('composer-ai/not-continuation'),
  directApply: client.includes('current.draft, review.result') && !client.includes('草稿在你审阅时已变化') && !client.includes('dsh-cai-spacer'),
  dockWidth: client.includes('--dsh-composer-card-max-width') && client.includes('margin:0 auto'),
  webGrounding: host.includes('web.search(') && host.includes('webSearchQueries') && host.includes('formatWebGrounding') && host.includes('maxResults: 3') && host.includes('WEB_SEARCH_TIMEOUT_MS'),
  sessionContext: host.includes('sessionContext') && client.includes('collectSessionContext') && client.includes('context: sessionContext') && client.includes('data-chat-flow-kind'),
  webUi: client.includes('data-dsh-cai-web') && client.includes('data-dsh-cai-web-item'),
  streamingJobs: host.includes("'writing/start'") && host.includes("'writing/poll'") && host.includes("'writing/cancel'") && host.includes('onText') && host.includes('onUsage') && host.includes('hasUsage'),
  streamingUi: client.includes("'writing/start'") && client.includes("'writing/poll'") && client.includes("'writing/cancel'") && client.includes('data-dsh-cai-review-stop') && client.includes('data-dsh-cai-review-continue') && client.includes('tokenUsageText'),
  autoWebLookup: host.includes('needsWebLookup') && host.includes("webMode === 'auto'") && host.includes('selectRelevantWebSources') && client.includes('data-dsh-cai-web-toggle') && client.includes("webSearchOn ? 'auto' : false"),
  noHedgePrompts: !host.includes('视为歧义') && !host.includes('不要下定义') && !host.includes('不要对你没有把握') && !host.includes('本次联网核实未完成'),
  contextFiltering: client.includes('sessionTermFromDraft') && client.includes('sentenceIsMeta') && client.includes('collectSessionContext(sourceText)') && client.includes('maxSentences'),
  draftContextGating: host.includes('residual.length < 8') && host.includes('needsWebLookup(source)'),
  zeroRuntimeDeps: !pkg.dependencies || Object.keys(pkg.dependencies).length === 0,
}
add('implementation-markers', Object.values(markers).every(Boolean), 'hardening and UI markers are present in the shipped plugin files', markers)

const evidencePath = path.join(ROOT, 'evidence', 'e2e', 'dsh-e2e.json')
let evidence = null
try { evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8')) } catch (error) { add('e2e-evidence-present', false, 'evidence/e2e/dsh-e2e.json is missing or unreadable', { error: String(error).slice(0, 200) }) }
if (evidence) {
  const ui = evidence.ui || {}
  const uiChecks = Array.isArray(ui.checks) ? ui.checks : []
  const failed = uiChecks.filter((item) => item.status !== 'pass').map((item) => item.id)
  add('e2e-evidence-present', evidence.ok === true && ui.ok === true, 'recorded isolated real-DSH run reports ok', { startedAt: evidence.startedAt, finishedAt: evidence.finishedAt, host: evidence.hostUrl })
  add('e2e-check-count', uiChecks.length >= 53 && failed.length === 0, 'at least 53 UI checks passed and none failed', { count: uiChecks.length, failed })
  const ids = new Set(uiChecks.map((item) => item.id))
  const required = ['rpc-requires-auth', 'concurrent-save-merge', 'shortcut-ignored-outside-composer', 'review-html-rendered-as-text', 'dock-controls-grouped', 'dock-matches-composer-card', 'dock-matches-composer-wide', 'session-context-captured', 'continue-web-grounded-2dhd', 'session-context-seeded', 'continue-does-not-reply-as-assistant', 'draft-change-applies-anyway', 'discard-closes-and-aborts', 'settings-save-host', 'settings-closes', 'merge-conflict-blocks-save', 'merge-load-latest-clears-block', 'merge-manual-retry-saves', 'polish-apply-edited-result', 'continue-apply-joins-naturally', 'continue-usage-reported', 'continue-stream-visible-before-done', 'continue-stop-keeps-partial', 'continue-after-edit-continues', 'continue-after-edit-usage-reported', 'web-auto-default-on', 'continue-plain-prose-skips-web', 'continue-no-context-writes-not-lectures', 'continue-context-only-2dhd', 'meta-chat-not-fed-to-continuation-context', 'continue-gta-writes-not-lectures', 'continue-2hhd-with-context-skips-web-and-writes']
  add('e2e-required-cases', required.every((id) => ids.has(id)), 'required security and interaction cases are all present', { missing: required.filter((id) => !ids.has(id)) })
  const finalState = ui.info && ui.info.finalState || {}
  add('e2e-final-state', finalState.guard === true && finalState.dock === true && finalState.review === null && finalState.settings === false && ((ui.info && ui.info.errors) || []).length === 0, 'plugin guard/dock remain healthy at the end and no page errors were recorded', { finalState: { guard: finalState.guard, dock: finalState.dock, review: finalState.review, settings: finalState.settings }, errors: (ui.info && ui.info.errors) || [] })
  const hs = ui.info && ui.info.hostStore
  add('e2e-host-store', !!(hs && hs.revision >= 21 && hs.prompts && hs.prompts[0] && hs.prompts[0].title === '设置页 Prompt'), 'the final host-owned prompt store was read back after UI saves and merge recovery', { revision: hs && hs.revision, firstTitle: hs && hs.prompts && hs.prompts[0] && hs.prompts[0].title })
}

if (NEGATIVE) add('negative-intentional-failure', false, 'Injected by --negative to prove the verifier fails when any check fails')

const failedFinal = checks.filter((item) => item.status !== 'pass')
const report = { mode: NEGATIVE ? 'negative' : 'normal', ok: failedFinal.length === 0, generatedAt: new Date().toISOString(), checks, failed: failedFinal.map((item) => item.id) }
fs.mkdirSync(path.join(ROOT, 'evidence'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'evidence', 'verify-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
console.log(JSON.stringify({ mode: report.mode, ok: report.ok, checks: checks.length, failed: report.failed }))
process.exit(failedFinal.length === 0 ? 0 : 1)
