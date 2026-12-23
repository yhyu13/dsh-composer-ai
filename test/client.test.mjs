import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.resolve(HERE, '..', 'lib', 'client.js'), 'utf8');

function loadClient() {
  const loaded = {};
  const window = {
    __ModuleLoader__: { load(def) { loaded.id = def.id; loaded.factory = def.factory; } },
  };
  const context = { window, console, setTimeout, clearTimeout, AbortController, URL };
  vm.runInNewContext(source, context, { filename: 'client.js' });
  assert.equal(loaded.id, 'dsh-composer-ai');
  const React = {
    createElement() { return null; },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useEffect() {},
    useRef(initial) { return { current: initial }; },
  };
  const ReactDOM = { createPortal(value) { return value; } };
  const exp = loaded.factory((name) => {
    if (name === 'react') return React;
    if (name === 'react-dom') return ReactDOM;
    throw new Error('unexpected require ' + name);
  });
  return { exp, window };
}

test('client entry exposes version, apply, inject, and internals', () => {
  const { exp, window } = loadClient();
  assert.equal(exp.version, '0.5.0');
  assert.equal(typeof exp.apply, 'function');
  assert.deepEqual(Array.from(exp.inject), ['slots', 'connection']);
  assert.equal(window.__dshComposerAiBundle__, true);
  assert.equal(window.__dshComposerAiInternals.version, '0.5.0');
});

test('shortcutDigit accepts only Ctrl+1..9 without extra modifiers', () => {
  const { exp } = loadClient();
  const d = exp.__internals.shortcutDigit;
  assert.equal(d({ ctrlKey: true, code: 'Digit1', key: '1' }), 1);
  assert.equal(d({ ctrlKey: true, code: 'Digit9', key: '9' }), 9);
  assert.equal(d({ ctrlKey: true, code: 'Numpad2', key: '2' }), 2);
  assert.equal(d({ ctrlKey: true, shiftKey: true, code: 'Digit1', key: '1' }), 0);
  assert.equal(d({ ctrlKey: true, altKey: true, code: 'Digit1', key: '1' }), 0);
  assert.equal(d({ ctrlKey: false, code: 'Digit1', key: '1' }), 0);
  assert.equal(d({ altKey: true, code: 'Digit3', key: '3' }), 3);
  assert.equal(d({ altKey: true, ctrlKey: true, code: 'Digit3', key: '3' }), 0);
  assert.equal(d({ ctrlKey: true, code: 'Digit0', key: '0' }), 0);
  assert.equal(d(null), 0);
});

test('continuation joining preserves prose and spacing across Chinese and English', () => {
  const { exp } = loadClient();
  const join = exp.__internals.joinContinuation;
  assert.equal(join('他走到门口，', '听见屋里有人说话。'), '他走到门口，听见屋里有人说话。');
  assert.equal(join('The door opened', 'and a cold wind came in.'), 'The door opened and a cold wind came in.');
  assert.equal(join('The door opened ', 'and a cold wind came in.'), 'The door opened and a cold wind came in.');
  assert.equal(join('他走到门口，', '。'), '他走到门口，。');
  assert.equal(join('', '新段落。'), '新段落。');
  assert.equal(exp.__internals.applyOperationToDraft('polish', '旧文', '新文'), '新文');
  assert.equal(exp.__internals.applyOperationToDraft('continue', '开头，', '结尾。'), '开头，结尾。');
});

test('insertPromptIntoDraft replaces or inserts at the captured selection', () => {
  const { exp } = loadClient();
  const add = exp.__internals.insertPromptIntoDraft;
  const calls = [];
  const actions = {
    setDraft(value) { calls.push(['setDraft', value]); },
    captureInsertion() { calls.push(['capture']); return { draftRev: 7, start: 2, end: 2 }; },
    insertText(value, span) { calls.push(['insertText', value, span]); return true; },
  };
  assert.equal(add(actions, '', '请继续', 'append'), true);
  assert.deepEqual(calls.shift(), ['setDraft', '请继续']);
  assert.equal(add(actions, '已有内容', '请继续', 'append'), true);
  assert.deepEqual(calls.shift(), ['capture']);
  assert.deepEqual(calls.shift(), ['insertText', '\n\n请继续', { draftRev: 7, start: 2, end: 2 }]);
  assert.equal(add(actions, '已有内容', '替换', 'replace'), true);
  assert.deepEqual(calls.shift(), ['setDraft', '替换']);
  assert.equal(add(actions, '已有内容\n', '追加', 'append'), true);
  assert.deepEqual(calls.shift(), ['capture']);
  assert.deepEqual(calls.shift(), ['insertText', '追加', { draftRev: 7, start: 2, end: 2 }]);
  assert.equal(add(null, 'x', 'y', 'append'), false);
});

test('settings validation and client normalization enforce limits', () => {
  const { exp } = loadClient();
  const helper = exp.__internals;
  assert.equal(helper.validateSettingsClient({ insertMode: 'append', prompts: [{ id: 'a', title: 'A', content: 'B' }] }), '');
  assert.match(helper.validateSettingsClient({ insertMode: 'append', prompts: [{ id: 'a', title: '', content: 'B' }] }), /缺少名称/);
  assert.match(helper.validateSettingsClient({ insertMode: 'append', prompts: [{ id: 'a', title: 'A', content: 'B' }, { id: 'a', title: 'C', content: 'D' }] }), /重复/);
  assert.match(helper.validateSettingsClient({ insertMode: 'other', prompts: [] }), /注入方式/);
  assert.match(helper.validateSettingsClient({ insertMode: 'append', prompts: [{ id: 'a', title: 'A', content: '😀'.repeat(1100) }] }), /4096 字节/);
  const normalized = helper.normalizeClientSettings({ insertMode: 'weird', revision: 4, prompts: [{ id: 'a', title: ' A ', content: ' B ' }, { title: '', content: 'x' }] });
  assert.equal(normalized.insertMode, 'append');
  assert.equal(normalized.revision, 4);
  assert.equal(normalized.prompts.length, 1);
  assert.equal(normalized.prompts[0].id, 'a');
  assert.equal(normalized.prompts[0].title, 'A');
  assert.equal(normalized.prompts[0].content, 'B');
  assert.match(helper.validateSettingsClient({ insertMode: 'append', prompts: [{ id: '__proto__', title: 'A', content: 'B' }] }), /保留 ID/);
  const reserved = helper.normalizeClientSettings({ prompts: [{ id: '__proto__', title: 'Bad', content: 'x' }, { id: 'ok', title: 'Ok', content: 'y' }] });
  assert.equal(reserved.prompts.length, 1);
  assert.equal(reserved.prompts[0].id, 'ok');
});

test('three-way merge keeps local and remote edits to different fields and prompts', () => {
  const { exp } = loadClient();
  const merge = exp.__internals.mergeSettings;
  const base = { insertMode: 'append', revision: 0, prompts: [{ id: 'a', title: 'A', content: 'a' }, { id: 'b', title: 'B', content: 'b' }] };
  const local = { insertMode: 'append', revision: 0, prompts: [{ id: 'a', title: 'A-local', content: 'a-local' }, { id: 'b', title: 'B', content: 'b' }] };
  const remote = { insertMode: 'replace', revision: 3, prompts: [{ id: 'a', title: 'A', content: 'a' }, { id: 'b', title: 'B-remote', content: 'b-remote' }, { id: 'c', title: 'C', content: 'c' }] };
  const merged = merge(base, local, remote);
  assert.equal(merged.ok, true);
  assert.equal(merged.settings.revision, 3);
  assert.equal(merged.settings.insertMode, 'replace');
  const byId = Object.fromEntries(merged.settings.prompts.map((p) => [p.id, p]));
  assert.equal(byId.a.title, 'A-local');
  assert.equal(byId.b.title, 'B-remote');
  assert.equal(byId.c.title, 'C');
  assert.equal(merged.settings.prompts.length, 3);
});

test('three-way merge reports true conflicts and keeps local additions and deletions', () => {
  const { exp } = loadClient();
  const merge = exp.__internals.mergeSettings;
  const base = { insertMode: 'append', revision: 0, prompts: [{ id: 'a', title: 'A', content: 'a' }, { id: 'b', title: 'B', content: 'b' }] };
  const localEdit = { insertMode: 'append', revision: 0, prompts: [{ id: 'a', title: 'A-local', content: 'a-local' }, { id: 'b', title: 'B', content: 'b' }] };
  const remoteEdit = { insertMode: 'append', revision: 2, prompts: [{ id: 'a', title: 'A-remote', content: 'a-remote' }, { id: 'b', title: 'B', content: 'b' }] };
  const conflicted = merge(base, localEdit, remoteEdit);
  assert.equal(conflicted.ok, false);
  assert.ok(conflicted.conflicts.some((name) => /A|A-local|A-remote/.test(name)));
  assert.equal(conflicted.settings, null);

  // Delete-vs-edit on the same prompt is always a conflict (both directions).
  const localDeleteVsRemoteEdit = merge(base, { ...base, prompts: [{ id: 'b', title: 'B', content: 'b' }] }, { ...base, prompts: [{ id: 'a', title: 'A-remote', content: 'a-remote' }, { id: 'b', title: 'B', content: 'b' }] });
  assert.equal(localDeleteVsRemoteEdit.ok, false);
  const remoteDeleteVsLocalEdit = merge(base, localEdit, { ...base, prompts: [{ id: 'b', title: 'B', content: 'b' }] });
  assert.equal(remoteDeleteVsLocalEdit.ok, false);

  // Both sides adding the same id is a conflict unless the added prompt is identical.
  const localSameId = { ...base, prompts: base.prompts.concat([{ id: 'same', title: 'Local', content: 'L' }]) };
  const remoteSameId = { ...base, prompts: base.prompts.concat([{ id: 'same', title: 'Remote', content: 'R' }]) };
  const sameIdConflict = merge(base, localSameId, remoteSameId);
  assert.equal(sameIdConflict.ok, false);
  const sameIdIdentical = merge(base, localSameId, { ...base, prompts: base.prompts.concat([{ id: 'same', title: 'Local', content: 'L' }]) });
  assert.equal(sameIdIdentical.ok, true);

  const localDelete = { insertMode: 'append', revision: 0, prompts: [{ id: 'a', title: 'A', content: 'a' }] };
  const deleted = merge(base, localDelete, { insertMode: 'append', revision: 1, prompts: base.prompts });
  assert.equal(deleted.ok, true);
  assert.equal(deleted.settings.prompts.map((p) => p.id).join(','), 'a');

  const localAdd = { insertMode: 'append', revision: 0, prompts: base.prompts.concat([{ id: 'd', title: 'D', content: 'd' }]) };
  const remoteAdd = { insertMode: 'append', revision: 1, prompts: base.prompts.concat([{ id: 'c', title: 'C', content: 'c' }]) };
  const both = merge(base, localAdd, remoteAdd);
  assert.equal(both.ok, true);
  assert.equal(Array.from(both.settings.prompts).map((p) => p.id).sort().join(','), 'a,b,c,d');

  const reorderedLocal = { insertMode: 'append', revision: 0, prompts: [{ id: 'b', title: 'B', content: 'b' }, { id: 'a', title: 'A', content: 'a' }] };
  const remoteContent = { insertMode: 'append', revision: 1, prompts: [{ id: 'a', title: 'A', content: 'a' }, { id: 'b', title: 'B-remote', content: 'b-remote' }] };
  const reordered = merge(base, reorderedLocal, remoteContent);
  assert.equal(reordered.ok, true);
  assert.equal(reordered.settings.prompts.map((p) => p.id).join(','), 'b,a');
  assert.equal(reordered.settings.prompts[0].title, 'B-remote');

  const modeVsPrompt = merge(base, { ...base, insertMode: 'replace' }, remoteContent);
  assert.equal(modeVsPrompt.ok, true);
  assert.equal(modeVsPrompt.settings.insertMode, 'replace');
  assert.equal(modeVsPrompt.settings.prompts[1].title, 'B-remote');
});

test('reloadLatestSettings refreshes only after a successful ensure and returns a detached copy', async () => {
  const { exp } = loadClient();
  const reload = exp.__internals.reloadLatestSettings;
  const remote = { version: 1, revision: 9, insertMode: 'append', prompts: [{ id: 'a', title: 'remote', content: 'x' }] };
  const calls = [];
  const store = {
    ensure(force) { calls.push(force); return Promise.resolve(); },
    getSnapshot() { return { data: remote }; },
  };
  const fresh = await reload(store);
  assert.equal(calls.join(','), 'true');
  assert.equal(fresh.revision, 9);
  fresh.prompts[0].title = 'mutated';
  assert.equal(remote.prompts[0].title, 'remote');

  const failing = { ensure() { return Promise.reject(new Error('offline')); }, getSnapshot() { return { data: remote }; } };
  await assert.rejects(() => reload(failing), /offline/);
  assert.equal(remote.revision, 9);
});

test('panelPosition clamps horizontally and picks the side with more room', () => {
  const { exp } = loadClient();
  const p = exp.__internals.panelPosition;
  const above = p({ left: 200, top: 600, bottom: 760, width: 600, height: 160 }, 680, 480, 1000, 800, 8);
  assert.equal(above.placement, 'above');
  assert.equal(above.style.left, 160);
  assert.equal(above.style.width, 680);
  assert.equal(above.style.bottom, 208);
  const below = p({ left: 20, top: 60, bottom: 220, width: 960, height: 160 }, 500, 400, 1000, 800, 8);
  assert.equal(below.placement, 'below');
  assert.equal(below.style.left, 250);
  assert.equal(below.style.width, 500);
  assert.equal(below.style.top, 228);
  const fallback = p(null, 500, 400, 1000, 800, 8);
  assert.equal(fallback.placement, 'fallback');
  assert.equal(fallback.style.left, 12);
});
