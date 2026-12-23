import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  apply, buildGenerationRequest, createPromptStore, createRpcHandler, defaultSettings, generateWriting,
  normalizeSettings, storePathFromEnv, RPC_CHANNEL, MAX_PROMPTS, MAX_TEXT_LENGTH, looksLikeAssistantReply, __internals,
} from '../lib/index.js';

function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-composer-ai-'));
  return { dir, file: path.join(dir, 'prompts.json') };
}

function assertOwnerOnly(file) {
  if (process.platform !== 'win32') return;
  const acl = execFileSync('icacls.exe', [file], { encoding: 'utf8', windowsHide: true });
  const aceLines = acl.split(/\r?\n/).map((line) => line.trim()).filter((line) => /:\([A-Z,]+\)(?:\([A-Z,]+\))*$/i.test(line));
  assert.equal(aceLines.length, 1, 'exactly one explicit ACE should remain');
  assert.match(acl, /\(F\)/);
  assert.ok(!acl.includes('(I)'), 'inherited ACEs should be removed');
}

async function* chunks(list) { for (const item of list) yield item; }

function fakeCtx(streamFactory, selection = { provider: 'p', model: 'm' }) {
  const calls = [];
  return {
    calls,
    get(name) { return name === 'agentDefaultModel' ? { currentSelection: () => selection } : undefined; },
    llm: {
      listProviders: () => ['p'],
      listModels: async () => [{ id: 'm' }],
      stream(options) { calls.push(options); const out = streamFactory(options); return typeof out[Symbol.asyncIterator] === 'function' ? out : chunks(out); },
    },
  };
}

const FENCE = String.fromCharCode(96).repeat(3);
const sampleSettings = { version: 1, insertMode: 'append', prompts: [{ id: 'p0', title: 'T', content: 'C' }] };

test('default settings are valid, revisioned, and contain four prompts', () => {
  const settings = defaultSettings();
  assert.equal(settings.version, 1);
  assert.equal(settings.revision, 0);
  assert.equal(settings.insertMode, 'append');
  assert.equal(settings.prompts.length, 4);
  assert.deepEqual(normalizeSettings(settings), settings);
});

test('normalizeSettings rejects invalid values and accepts nine prompts', () => {
  assert.throws(() => normalizeSettings(null), /设置必须是一个对象/);
  assert.throws(() => normalizeSettings({ prompts: 'x' }), /prompts 必须是数组/);
  const tooMany = Array.from({ length: MAX_PROMPTS + 1 }, (_, i) => ({ id: 'p' + i, title: 't' + i, content: 'c' + i }));
  assert.throws(() => normalizeSettings({ prompts: tooMany }), /最多保存/);
  const nine = Array.from({ length: MAX_PROMPTS }, (_, i) => ({ id: 'p' + i, title: ' t' + i + ' ', content: ' c' + i + ' ' }));
  const normalized = normalizeSettings({ insertMode: 'replace', prompts: nine, revision: 7 });
  assert.equal(normalized.prompts.length, 9);
  assert.equal(normalized.prompts[0].title, 't0');
  assert.equal(normalized.insertMode, 'replace');
  assert.equal(normalized.revision, 7);
  assert.throws(() => normalizeSettings({ prompts: [{ id: 'a', title: 'x', content: '' }] }), /缺少内容/);
  assert.throws(() => normalizeSettings({ prompts: [{ id: 'a', title: 'x', content: 'y' }, { id: 'a', title: 'z', content: 'w' }] }), /不能重复/);
  assert.throws(() => normalizeSettings({ prompts: [{ id: 'a', title: 'x', content: '😀'.repeat(1100) }] }), /4096 字节/);
  for (const id of ['__proto__', 'constructor', 'prototype']) {
    assert.throws(() => normalizeSettings({ prompts: [{ id, title: 'x', content: 'y' }] }), /保留 ID/);
  }
});

test('normalizeSettings rebuilds explicit fields and ignores prototype-polluting keys', () => {
  const raw = JSON.parse('{"__proto__":{"polluted":true},"insertMode":"append","prompts":[{"__proto__":{"x":1},"id":"a","title":"A","content":"B","extra":"ignored"}]}');
  const normalized = normalizeSettings(raw);
  assert.deepEqual(Object.keys(normalized.prompts[0]), ['id', 'title', 'content']);
  assert.equal({}.polluted, undefined);
  assert.equal(normalized.prompts[0].extra, undefined);
});

test('store saves atomically, bumps revision, quarantines corruption, and rejects stale writes', async () => {
  const { dir, file } = tempStore();
  try {
    const store = createPromptStore(file);
    assert.equal((await store.read()).revision, 0);
    fs.writeFileSync(file, '{broken', 'utf8');
    const fallback = await store.read();
    assert.equal(fallback.prompts.length, 4);
    const backups = fs.readdirSync(dir).filter((name) => name.startsWith('prompts.json.corrupt-'));
    assert.equal(backups.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), '{broken');
    assertOwnerOnly(path.join(dir, backups[0]));
    const saved = await store.save({ insertMode: 'replace', prompts: [{ id: 'mine-1', title: '我的', content: '请继续。' }] }, 0);
    assertOwnerOnly(file);
    assert.equal(saved.revision, 1);
    assert.equal(saved.insertMode, 'replace');
    assert.deepEqual(await store.read(), saved);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), saved);
    await assert.rejects(() => store.save(sampleSettings, 0), (error) => error.code === 'composer-ai/conflict');
    const second = await store.save(sampleSettings, 1);
    assert.equal(second.revision, 2);
    await assert.rejects(() => store.save(sampleSettings, undefined), /expectedRevision/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Windows ACL verification rejects extra, wrong-trustee, and inherited ACEs', { skip: process.platform !== 'win32' }, async () => {
  const { dir, file } = tempStore();
  try {
    fs.writeFileSync(file, 'x');
    await __internals.hardenFileAcl(file);
    await assert.doesNotReject(() => __internals.verifyWindowsAcl(file));

    // Extra explicit allow ACE (Everyone read) must fail the single-ACE assertion.
    execFileSync(__internals.ICACLS_EXE, [file, '/grant', '*S-1-1-0:(R)', '/Q'], { windowsHide: true });
    await assert.rejects(() => __internals.verifyWindowsAcl(file), /unexpected explicit ACE count/);

    // Exactly one (F) ACE but owned by Everyone, not the current user, must fail the trustee assertion.
    const wrong = path.join(dir, 'wrong.json');
    fs.writeFileSync(wrong, 'x');
    execFileSync(__internals.ICACLS_EXE, [wrong, '/inheritance:r', '/grant:r', '*S-1-1-0:(F)', '/Q'], { windowsHide: true });
    await assert.rejects(() => __internals.verifyWindowsAcl(wrong), /unexpected trustee or rights/);

    // An inherited ACE left in place must fail verification.
    const inherited = path.join(dir, 'inherited.json');
    fs.writeFileSync(inherited, 'x');
    await assert.rejects(() => __internals.verifyWindowsAcl(inherited), /ACL verification failed/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Windows user SID validation rejects builtin/group SIDs and accepts local and Entra-style users', () => {
  for (const bad of ['S-1-1-0', 'S-1-0-0', 'S-1-5-11', 'S-1-5-18', 'S-1-5-19', 'S-1-5-20', 'S-1-5-32-544', 'not-a-sid']) {
    assert.equal(__internals.isAcceptableUserSid(bad), false, bad);
  }
  for (const good of ['S-1-5-21-1-2-3-1002', 'S-1-12-1-1111111111-2222222222-3333333333-4444444444']) {
    assert.equal(__internals.isAcceptableUserSid(good), true, good);
  }
});

test('store refuses oversized files and non-regular paths without overwriting them', async () => {
  const { dir, file } = tempStore();
  try {
    const huge = Buffer.alloc(70 * 1024, 0x61);
    fs.writeFileSync(file, huge);
    const store = createPromptStore(file);
    await assert.rejects(() => store.read(), (error) => error.code === 'composer-ai/storage-too-large');
    assert.equal(fs.statSync(file).size, huge.length);
    fs.rmSync(file);
    fs.mkdirSync(file);
    await assert.rejects(() => store.read(), (error) => error.code === 'composer-ai/storage-invalid');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('storePathFromEnv prefers explicit override, then DSH_HOME', () => {
  assert.equal(storePathFromEnv({ DSH_COMPOSER_AI_STORE: 'C:/x/custom.json', DSH_HOME: 'C:/x/home' }, 'C:/Users/u'), path.resolve('C:/x/custom.json'));
  assert.equal(storePathFromEnv({ DSH_HOME: 'C:/x/home' }, 'C:/Users/u'), path.join('C:/x/home', 'composer-ai-prompts.json'));
  assert.equal(storePathFromEnv({}, 'C:/Users/u'), path.join('C:/Users/u', '.dsh', 'composer-ai-prompts.json'));
});

test('buildGenerationRequest refactors polish with critical thinking and continue as pure text continuation', () => {
  const model = { provider: 'p', model: 'm' };
  const polish = buildGenerationRequest('polish', '这段话有语病。', model);
  assert.equal(polish.provider, 'p');
  assert.equal(polish.model, 'm');
  assert.equal(polish.maxTokens, 4096);
  assert.match(polish.system, /批判性思维/);
  assert.match(polish.system, /专业编辑/);
  assert.match(polish.system, /不新增原文没有的事实/);
  assert.match(polish.system, /只输出润色后的完整正文/);
  assert.match(polish.messages[0].content[0].text, /专业编辑 \+ 批判性审校/);
  assert.match(polish.messages[0].content[0].text, /这段话有语病/);
  const cont = buildGenerationRequest('continue', '你好deepseek', model);
  assert.equal(cont.maxTokens, 2048);
  assert.match(cont.system, /不是聊天助手/);
  assert.match(cont.system, /不要自我介绍/);
  assert.match(cont.system, /只输出新增的续写正文/);
  assert.match(cont.system, /反例（禁止/);
  assert.match(cont.system, /我是写作助手/);
  assert.match(cont.messages[0].content[0].text, /不是给你的指令/);
  assert.match(cont.messages[0].content[0].text, /待续写草稿/);
  const repaired = buildGenerationRequest('continue', '你好deepseek', model, { repairAssistantReply: true });
  assert.match(repaired.system, /纠正提醒/);
  assert.throws(() => buildGenerationRequest('polish', '   ', model), /先.*写点内容/);
  assert.throws(() => buildGenerationRequest('polish', 'x'.repeat(MAX_TEXT_LENGTH + 1), model), /不能超过/);
  assert.throws(() => buildGenerationRequest('rewrite', 'abc', model), /不支持/);
});

test('looksLikeAssistantReply catches the observed assistant reply and ignores real continuations', () => {
  for (const bad of [
    '你好！我是写作助手，很高兴见到你。有什么需要我帮忙续写或创作的吗？',
    '您好，我是智能助手，可以帮您改写。',
    '有什么可以帮你？',
    '我是AI'
  ]) assert.equal(looksLikeAssistantReply(bad), true, bad);
  for (const good of ['，今天想请你帮我改一段产品介绍。', '窗外的雨却还没有停。', '，我接着写完这一段。']) {
    assert.equal(looksLikeAssistantReply(good), false, good);
  }
});

test('generateWriting retries an assistant-like continuation once, then blocks a repeated bad reply', async () => {
  const replies = ['你好！我是写作助手，很高兴见到你。有什么需要我帮忙续写或创作的吗？', '，今天想请你帮我改一段产品介绍。'];
  let index = 0;
  const ctx = fakeCtx(function* () { const text = replies[Math.min(index, replies.length - 1)]; index += 1; yield { type: 'text-delta', index: 0, text }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  const result = await generateWriting(ctx, { operation: 'continue', text: '你好deepseek' }, undefined);
  assert.equal(result.text, replies[1]);
  assert.equal(ctx.calls.length, 2);
  assert.match(ctx.calls[0].system, /反例（禁止/);
  assert.match(ctx.calls[1].system, /纠正提醒/);
  const badCtx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '你好！我是写作助手，很高兴见到你。有什么可以帮你？' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  await assert.rejects(() => generateWriting(badCtx, { operation: 'continue', text: '你好deepseek' }), (error) => error.code === 'composer-ai/not-continuation');
  assert.equal(badCtx.calls.length, 2);
});

test('webSearchQueries uses session context and spelling rotations for 2dhd', () => {
  const q = __internals.webSearchQueries('2dhd是一种', '用户：补充一下：2dhd是一种游戏美术风格。');
  assert.ok(q.some((x) => /hd2d/i.test(x) && /游戏美术/.test(x)), JSON.stringify(q));
  assert.ok(q.length <= 4);
  const q2 = __internals.webSearchQueries('2dhd是一种', '');
  assert.ok(q2.some((x) => /^2dhd/.test(x)));
  assert.ok(q2.some((x) => /hd2d/i.test(x)));
});

test('webSearchQueries keeps the natural phrase and rotates only the mixed term', () => {
  const q = __internals.webSearchQueries('2dHD是一种', '');
  assert.equal(q[0], '2dHD是一种');
  assert.ok(q.some((x) => x === 'hd2d是一种'), JSON.stringify(q));
  assert.ok(!q.includes('2dHD'));
  const qc = __internals.webSearchQueries('2dHD是一种', '用户：补充一下：2dhd是一种游戏美术风格。');
  assert.equal(qc[0], '2dhd是一种游戏美术风格');
  assert.ok(qc.some((x) => x === 'hd2d是一种游戏美术风格'), JSON.stringify(qc));
  assert.ok(qc.length <= 4);
});

test('selectRelevantWebSources picks one coherent reading and ignores the conflicting spelling', () => {
  const results = [
    { query: '2dHD是一种', sources: [{ url: 'https://www.rcsb.org/structure/2DHD', title: '2DHD protein structure', snippet: 'Haloalkane dehalogenase enzyme structure', query: '2dHD是一种' }] },
    { query: 'hd2d是一种', sources: [{ url: 'https://example.com/hd2d', title: 'HD-2D 游戏美术风格', snippet: '2D像素角色放入3D场景，歧路旅人', query: 'hd2d是一种' }] },
  ];
  const withContext = __internals.selectRelevantWebSources(results, '2dHD是一种', '用户：2dhd是一种游戏美术风格。');
  assert.deepEqual(withContext.map((s) => s.url), ['https://example.com/hd2d']);
  const withoutContext = __internals.selectRelevantWebSources(results, '2dHD是一种', '');
  assert.deepEqual(withoutContext.map((s) => s.url), ['https://example.com/hd2d']);
});

test('web grounding prompt no longer tells the model to hedge or define nothing; disabled search is skipped', async () => {
  const web = { attempted: true, ok: true, queries: ['2dHD是一种'], sources: [{ url: 'https://example.com/hd2d', title: 'HD-2D', snippet: '游戏美术', query: '2dHD是一种' }] };
  const req = buildGenerationRequest('continue', '2dHD是一种', { provider: 'p', model: 'm' }, { web });
  const prompt = JSON.stringify(req.messages);
  assert.ok(!prompt.includes('视为歧义'));
  assert.ok(!prompt.includes('不要下定义'));
  assert.ok(!prompt.includes('不要对你没有把握'));
  const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '游戏美术风格。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  let searched = false;
  ctx.web = { searchReady: async () => true, search: async () => { searched = true; return { sources: [] }; } };
  const result = await generateWriting(ctx, { operation: 'continue', text: '2dHD是一种', webSearch: false }, undefined);
  assert.equal(searched, false);
  assert.equal(result.web.disabled, true);
  assert.equal(result.web.attempted, false);
  assert.ok(ctx.calls[0].messages.some((m) => JSON.stringify(m).includes('2dHD是一种')));
});

test('auto web lookup runs only for mixed alphanumeric terms and can be disabled', async () => {
  assert.equal(__internals.needsWebLookup('2dHD是一种'), true);
  assert.equal(__internals.needsWebLookup('这是一段普通的中文续写。'), false);
  assert.equal(__internals.needsWebLookup('2hHD 是一种把像素美术与现代光影、景深、粒子效果叠在一起的视觉风格，'), false);

  function makeCtx() {
    const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '游戏美术风格。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
    ctx.searched = 0;
    ctx.web = { searchReady: async () => true, search: async () => { ctx.searched += 1; return { sources: [] }; } };
    return ctx;
  }
  const ctxTerm = makeCtx();
  const autoTerm = await generateWriting(ctxTerm, { operation: 'continue', text: '2dHD是一种', webSearch: 'auto' }, undefined);
  assert.ok(ctxTerm.searched >= 1);
  assert.equal(autoTerm.web.disabled, false);
  assert.equal(autoTerm.web.attempted, true);

  const ctxPlain = makeCtx();
  const autoPlain = await generateWriting(ctxPlain, { operation: 'continue', text: '这是一段普通的中文续写。', webSearch: 'auto' }, undefined);
  assert.equal(ctxPlain.searched, 0);
  assert.equal(autoPlain.web.disabled, true);

  const ctxOff = makeCtx();
  const offTerm = await generateWriting(ctxOff, { operation: 'continue', text: '2dHD是一种', webSearch: false }, undefined);
  assert.equal(ctxOff.searched, 0);
  assert.equal(offTerm.web.disabled, true);
});

test('generateWriting performs web search by default, injects session context and returns sources', async () => {
  const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '游戏美术风格，常以像素角色搭配3D光影。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  const webCalls = [];
  ctx.web = {
    searchReady: async () => true,
    search: async (request) => { webCalls.push(request); return { sources: request.query.toLowerCase().includes('hd2d') ? [{ url: 'https://example.com/hd2d', title: 'HD-2D 风格', snippet: '2D像素人物与3D场景' }] : [{ url: 'https://www.rcsb.org/structure/2DHD', title: 'PDB 2DHD', snippet: 'Haloalkane dehalogenase' }] }; },
  };
  const result = await generateWriting(ctx, { operation: 'continue', text: '2dhd是一种', context: '用户：补充一下：2dhd是一种游戏美术风格。' }, undefined);
  assert.ok(webCalls.length >= 2);
  assert.ok(webCalls.every((call) => call.maxResults === 3 && call.llmProvider === 'p'));
  assert.ok(webCalls.some((call) => /hd2d/i.test(call.query)));
  assert.equal(result.web.ok, true);
  assert.ok(result.web.sources.some((source) => /example\.com\/hd2d/.test(source.url)));
  const prompt = ctx.calls[0].messages[0].content[0].text;
  assert.match(prompt, /会话上下文/);
  assert.match(prompt, /联网核实参考/);
  assert.match(prompt, /HD-2D 风格/);
  assert.match(prompt, /2dhd是一种游戏美术风格/);
  assert.match(ctx.calls[0].system, /联网核实规则/);
});

test('generateWriting runs web search inside the session agent initiator', async () => {
  const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '游戏美术风格。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  const agent = { sessionId: 'session-test' };
  let active = null;
  ctx.agents = {
    get(id) { return id === 'session-test' ? agent : undefined; },
    withInitiator(a, operation) { active = a; try { return Promise.resolve().then(operation).finally(() => { if (active === a) active = null; }); } catch (error) { active = null; throw error; } },
  };
  ctx.web = {
    search: async () => { if (active !== agent) { const error = new Error('missing'); error.code = 'WEB_PROVIDER_CREDENTIAL_MISSING'; throw error; } return { sources: [{ url: 'https://example.com/hd2d', title: 'HD-2D', snippet: '2D像素与3D场景' }] }; },
  };
  const withAgent = await generateWriting(ctx, { operation: 'continue', text: '2dhd是一种', context: '用户：2dhd是一种游戏美术风格。', sessionId: 'session-test' }, undefined);
  assert.equal(withAgent.web.ok, true);
  const withoutAgent = await generateWriting(ctx, { operation: 'continue', text: '2dhd是一种' }, undefined);
  assert.equal(withoutAgent.web.ok, false);
  assert.match(withoutAgent.web.note, /WEB_PROVIDER_CREDENTIAL_MISSING/);
  assert.equal(__internals.normalizeSessionId('bad id!'), '');
});

test('generateWriting still works without a web service and marks the result unverified', async () => {
  const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '，它属于一种视觉风格。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  const result = await generateWriting(ctx, { operation: 'continue', text: 'x是一种' }, undefined);
  assert.equal(result.web.ok, false);
  assert.match(result.web.note, /不可用|未配置/);
  assert.doesNotMatch(ctx.calls[0].system, /不要下定义|本次联网核实未完成/);
  assert.match(ctx.calls[0].messages[0].content[0].text, /联网核实未完成/);
  const tooLong = fakeCtx(function* () { yield { type: 'finish', reason: { kind: 'stop' } }; });
  await assert.rejects(() => generateWriting(tooLong, { operation: 'continue', text: 'abc', context: 'x'.repeat(6001) }), (error) => error.code === 'composer-ai/context-too-long');
});

test('generateWriting consumes text-delta chunks, unwraps a single fence, passes a signal, and reports finish state', async () => {
  const ctx = fakeCtx(function* () {
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: FENCE + 'markdown\n' };
    yield { type: 'text-delta', index: 0, text: '润色后的第一句。' };
    yield { type: 'text-delta', index: 0, text: '润色后的第二句。\n' + FENCE };
    yield { type: 'finish', reason: { kind: 'stop' } };
  });
  const result = await generateWriting(ctx, { operation: 'polish', text: '有语病的一段话。' }, undefined);
  assert.equal(result.text, '润色后的第一句。润色后的第二句。');
  assert.equal(result.operation, 'polish');
  assert.equal(result.model.provider, 'p');
  assert.equal(result.model.model, 'm');
  assert.equal(result.finish, 'stop');
  assert.equal(result.truncated, false);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.calls[0].provider, 'p');
  assert.equal(ctx.calls[0].model, 'm');
  assert.equal(ctx.calls[0].maxTokens, 4096);
  assert.ok(ctx.calls[0].signal instanceof AbortSignal);
});

test('generateWriting surfaces model errors, abort, timeout, oversized output, empty output, and no model', async () => {
  const errorCtx = fakeCtx(function* () {
    yield { type: 'finish', reason: { kind: 'error', failure: { code: 'AUTH', message: 'bad key' } } };
  });
  await assert.rejects(() => generateWriting(errorCtx, { operation: 'continue', text: 'abc' }), /模型鉴权失败/);

  const emptyCtx = fakeCtx(function* () { yield { type: 'finish', reason: { kind: 'stop' } }; });
  await assert.rejects(() => generateWriting(emptyCtx, { operation: 'continue', text: 'abc' }), /没有返回可用文本/);

  const longCtx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: 'x'.repeat(16001) }; yield { type: 'finish', reason: { kind: 'stop' } }; });
  await assert.rejects(() => generateWriting(longCtx, { operation: 'polish', text: 'abc' }), (error) => error.code === 'composer-ai/output-too-long');

  const abort = new AbortController();
  abort.abort();
  const abortCtx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: 'x' }; });
  await assert.rejects(() => generateWriting(abortCtx, { operation: 'polish', text: 'abc' }, abort.signal), /已取消生成/);

  async function* waitForAbort(options) {
    if (!options.signal.aborted) await new Promise((resolve) => options.signal.addEventListener('abort', resolve, { once: true }));
    yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED', message: 'aborted' } } };
  }
  const timeoutCtx = fakeCtx(waitForAbort);
  // AbortSignal.timeout uses an unref'd timer; keep the test event loop alive while waiting for it.
  const keepAlive = setTimeout(() => {}, 200);
  try {
    await assert.rejects(() => generateWriting(timeoutCtx, { operation: 'polish', text: 'abc' }, undefined, { timeoutMs: 30 }), (error) => error.code === 'composer-ai/timeout');
  } finally { clearTimeout(keepAlive); }

  const cancelCtx = fakeCtx(waitForAbort);
  const controller = new AbortController();
  const pending = generateWriting(cancelCtx, { operation: 'polish', text: 'abc' }, controller.signal, { timeoutMs: 5000 });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(() => pending, (error) => error.code === 'composer-ai/aborted');

  const noModel = { get: () => undefined, llm: { listProviders: () => [], listModels: async () => [] } };
  await assert.rejects(() => generateWriting(noModel, { operation: 'polish', text: 'abc' }), /没有可用的模型/);
});

test('createRpcHandler supports get/save/generate, rate limit, conflict, and sanitized failures', async () => {
  const { dir, file } = tempStore();
  try {
    const store = createPromptStore(file);
    const ctx = fakeCtx(function* () { yield { type: 'text-delta', index: 0, text: '好。' }; yield { type: 'finish', reason: { kind: 'stop' } }; });
    const handler = createRpcHandler(ctx, store);
    const got = await handler('prompts/get', {}, undefined);
    assert.equal(got.ok, true);
    assert.equal(got.value.prompts.length, 4);
    const saved = await handler('prompts/save', { expectedRevision: 0, settings: { insertMode: 'append', prompts: [{ id: 'x', title: 'X', content: 'Y' }] } }, undefined);
    assert.equal(saved.ok, true);
    assert.equal(saved.value.prompts[0].id, 'x');
    assert.equal(saved.value.revision, 1);
    const conflict = await handler('prompts/save', { expectedRevision: 0, settings: { insertMode: 'append', prompts: [{ id: 'x', title: 'X', content: 'Y' }] } }, undefined);
    assert.equal(conflict.ok, false);
    assert.equal(conflict.error.code, 'composer-ai/conflict');
    const generated = await handler('writing/generate', { operation: 'polish', text: '原文' }, undefined);
    assert.equal(generated.ok, true);
    assert.equal(generated.value.text, '好。');
    const bad = await handler('prompts/save', { expectedRevision: 1, settings: { prompts: [{ id: 'x', title: '', content: 'Y' }] } }, undefined);
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, 'composer-ai/invalid-settings');
    const missing = await handler('nope', {}, undefined);
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'composer-ai/not-found');

    const limited = createRpcHandler(ctx, store, { generate: async () => ({ text: 'ok' }), rateLimit: { max: 2, windowMs: 60000 } });
    assert.equal((await limited('writing/generate', {}, undefined)).ok, true);
    assert.equal((await limited('writing/generate', {}, undefined)).ok, true);
    const third = await limited('writing/generate', {}, undefined);
    assert.equal(third.ok, false);
    assert.equal(third.error.code, 'composer-ai/rate-limited');

    const leaking = createRpcHandler(ctx, store, { generate: async () => { throw new Error('C:/secret/path/should-not-leak'); } });
    const leaked = await leaking('writing/generate', {}, undefined);
    assert.equal(leaked.ok, false);
    assert.equal(leaked.error.code, 'composer-ai/internal');
    assert.equal(leaked.error.message, '操作失败，请稍后重试。');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('createRpcHandler caps concurrent generations and rejects excess calls without invoking the model', async () => {
  let calls = 0;
  const pending = [];
  const generate = () => new Promise((resolve) => { calls += 1; pending.push(resolve); });
  const handler = createRpcHandler({}, {}, { generate, maxConcurrent: 1, rateLimit: { max: 10, windowMs: 60000 } });
  const first = handler('writing/generate', {}, undefined);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await handler('writing/generate', {}, undefined);
  assert.equal(second.ok, false);
  assert.equal(second.error.code, 'composer-ai/busy');
  assert.equal(calls, 1);
  pending.shift()({ text: 'ok' });
  assert.equal((await first).ok, true);
  const third = handler('writing/generate', {}, undefined);
  await new Promise((resolve) => setTimeout(resolve, 5));
  pending.shift()({ text: 'again' });
  assert.equal((await third).ok, true);
  assert.equal(calls, 2);
});

test('generateWriting reports streamed text and token usage chunks', async () => {
  const ctx = fakeCtx(function* () {
    yield { type: 'text-delta', index: 0, text: '你' };
    yield { type: 'text-delta', index: 0, text: '好' };
    yield { type: 'usage', usage: { inputTokens: 9, outputTokens: 2, totalTokens: 11, cacheReadTokens: 3, cacheWriteTokens: 0, reasoningTokens: 0 } };
    yield { type: 'finish', reason: { kind: 'stop' } };
  });
  const seen = [];
  const usages = [];
  const result = await generateWriting(ctx, { operation: 'continue', text: '草稿' }, undefined, { onText: (text) => seen.push(text), onUsage: (usage) => usages.push(usage) });
  assert.equal(result.text, '你好');
  assert.deepEqual(seen, ['你', '你好']);
  assert.equal(result.usage.inputTokens, 9);
  assert.equal(result.usage.outputTokens, 2);
  assert.equal(result.usage.cacheReadTokens, 3);
  assert.equal(result.usage.totalTokens, 11);
  assert.equal(result.usage.hasUsage, true);
  assert.equal(usages[usages.length - 1].outputTokens, 2);
  assert.equal(__internals.cleanStreamingOutput(String.fromCharCode(96).repeat(3) + 'md\nopening text\n' + String.fromCharCode(96).repeat(3)), 'opening text');
});

test('writing/start streams progress, returns web and usage, and cancel keeps partial text', async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const usage = { inputTokens: 10, outputTokens: 2, totalTokens: 12, cacheReadTokens: 4, cacheWriteTokens: 0, reasoningTokens: 0, hasUsage: true };
  const web = { attempted: true, ok: true, queries: ['q'], sources: [{ url: 'https://example.com/a', title: 'A', snippet: 'S' }], note: '', errors: [] };
  const generate = async (payload, signal, options = {}) => {
    options.onStage({ stage: 'searching', queries: 1 });
    await wait(5);
    options.onWeb(web);
    options.onStage({ stage: 'writing' });
    options.onText('第一');
    if (payload.text === 'cancel') {
      await new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => { const error = new Error('cancelled'); error.code = 'composer-ai/aborted'; reject(error); }, { once: true });
      });
    }
    await wait(5);
    options.onText('第一第二');
    options.onUsage(usage);
    return { text: '第一第二', model: { provider: 'p', model: 'm' }, finish: 'stop', truncated: false, usage, web };
  };
  const handler = createRpcHandler({}, {}, { generate, jobTtlMs: 5000, rateLimit: { max: 20, windowMs: 60000 } });
  const started = await handler('writing/start', { text: 'ok' }, undefined);
  assert.equal(started.ok, true);
  assert.equal(typeof started.value.jobId, 'string');
  let done = started.value;
  for (let i = 0; i < 40 && done.status === 'running'; i += 1) { await wait(5); done = (await handler('writing/poll', { jobId: started.value.jobId }, undefined)).value; }
  assert.equal(done.status, 'done');
  assert.equal(done.text, '第一第二');
  assert.equal(done.web.ok, true);
  assert.equal(done.usage.outputTokens, 2);
  assert.equal(done.done, true);

  const streaming = await handler('writing/start', { text: 'cancel' }, undefined);
  let partial = streaming.value;
  for (let i = 0; i < 40 && partial.text !== '第一'; i += 1) { await wait(5); partial = (await handler('writing/poll', { jobId: streaming.value.jobId }, undefined)).value; }
  assert.equal(partial.text, '第一');
  const cancelled = await handler('writing/cancel', { jobId: streaming.value.jobId }, undefined);
  assert.equal(cancelled.value.status, 'stopped');
  assert.equal(cancelled.value.text, '第一');
  await wait(20);
  const after = await handler('writing/poll', { jobId: streaming.value.jobId }, undefined);
  assert.equal(after.value.status, 'stopped');
  assert.equal(after.value.text, '第一');
  assert.equal((await handler('writing/poll', { jobId: 'missing' }, undefined)).error.code, 'composer-ai/job-not-found');
});

test('apply registers one authenticated RPC channel and is effect-owned', () => {
  const calls = [];
  const ctx = {
    connection: { rpc: { handle(channel, handler) { calls.push({ channel, handler }); return Promise.resolve(); } } },
    effect(fn) { const dispose = fn(); calls.push({ effectDispose: dispose }); },
  };
  apply(ctx, { storePath: path.join(os.tmpdir(), 'dsh-composer-ai-unused.json') });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].channel, RPC_CHANNEL);
  assert.equal(typeof calls[0].handler, 'function');
  assert.equal(typeof calls[1].effectDispose.then, 'function');
});
