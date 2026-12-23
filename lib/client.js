// dsh-composer-ai — composer AI writing review + Ctrl+1..9 quick prompts.
// Hand-written DSH client bundle (no build step): exports apply/inject for the ModuleLoader.
(function () {
  'use strict';
  if (window.__dshComposerAiBundle__ === true) return;
  if (!window.__ModuleLoader__ || typeof window.__ModuleLoader__.load !== 'function') return;
  try {
    window.__ModuleLoader__.load({
      id: 'dsh-composer-ai',
      factory: function (require) {
        var module = { exports: {} };
        var exports = module.exports;
        var React = require('react');
        var ReactDOM = require('react-dom');
        var h = React.createElement;
        var useState = React.useState;
        var useEffect = React.useEffect;
        var useRef = React.useRef;
        var createPortal = ReactDOM.createPortal;

        var VERSION = '0.5.0';
        var GUARD = '__dshComposerAiV1';
        var RPC_CHANNEL = '/dsh-composer-ai';
        var STYLE_ID = 'dsh-composer-ai-style';
        var MAX_PROMPTS = 9;
        var MAX_TITLE_LENGTH = 40;
        var MAX_TITLE_BYTES = 160;
        var MAX_PROMPT_LENGTH = 4000;
        var MAX_PROMPT_BYTES = 4096;
        var MAX_STORE_BYTES = 64 * 1024;
        var MAX_TEXT_LENGTH = 12000;

        var STYLE_TEXT = [
          '.dsh-cai-dock{display:flex;align-items:center;justify-content:flex-start;gap:6px;width:100%;max-width:var(--dsh-composer-card-max-width,912px);margin:0 auto;min-width:0;box-sizing:border-box;padding:0 2px 6px;color:var(--dsw-alias-label-secondary,#61666b);font-family:var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);font-size:12px;line-height:1.2}',
          '.dsh-cai-group{display:flex;align-items:center;gap:4px;min-width:0}',
          '.dsh-cai-chip{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:999px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-secondary,#61666b);font:500 12px/1 var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);cursor:pointer;white-space:nowrap;box-sizing:border-box;transition:background .12s,border-color .12s,color .12s,transform .12s}',
          '.dsh-cai-chip:hover:not(:disabled){background:var(--dsw-alias-bg-hover,#f3f4f6);color:var(--dsw-alias-label-primary,#16181d);border-color:var(--dsw-alias-border-l3,#00000029)}',
          '.dsh-cai-chip:active:not(:disabled){transform:translateY(1px)}',
          '.dsh-cai-chip:disabled{opacity:.45;cursor:default}',
          '.dsh-cai-chip:focus-visible,.dsh-cai-btn:focus-visible,.dsh-cai-icon:focus-visible,.dsh-cai-prompt-row:focus-visible,.dsh-cai-input:focus-visible,.dsh-cai-textarea:focus-visible,.dsh-cai-select:focus-visible{outline:2px solid var(--dsw-alias-link,#4d6bfe);outline-offset:1px}',
          '.dsh-cai-chip-soft{border-color:transparent;background:transparent;color:var(--dsw-alias-label-tertiary,#81858c)}',
          '.dsh-cai-chip-soft:hover:not(:disabled){background:var(--dsw-alias-bg-hover,#f3f4f6);color:var(--dsw-alias-label-primary,#16181d)}',
          '.dsh-cai-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-bottom-width:2px;border-radius:5px;background:var(--dsw-alias-bg-base,#f7f8fa);color:var(--dsw-alias-label-tertiary,#6b7280);font:600 10px/1 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:nowrap}',
          '.dsh-cai-notice{max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#81858c);font-size:11px}',
          '.dsh-cai-popover,.dsh-cai-review{position:fixed;z-index:2147483000;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--dsw-alias-border-l3,#00000029);border-radius:14px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16181d);box-shadow:0 18px 48px rgba(15,23,42,.16),0 3px 10px rgba(15,23,42,.08);font-family:var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);font-size:13px;line-height:1.5;text-align:left}',
          '.dsh-cai-popover *,.dsh-cai-review *,.dsh-cai-dock *,.dsh-cai-settings *{box-sizing:border-box}',
          '.dsh-cai-panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,#0000001a);flex:0 0 auto;min-width:0}',
          '.dsh-cai-panel-title{font-weight:650;font-size:14px;letter-spacing:0;color:var(--dsw-alias-label-primary,#16181d);display:flex;align-items:center;gap:7px;min-width:0}',
          '.dsh-cai-panel-sub{color:var(--dsw-alias-label-tertiary,#81858c);font-size:11px;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
          '.dsh-cai-icon{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#61666b);font-size:17px;line-height:1;cursor:pointer;padding:0}',
          '.dsh-cai-icon:hover{background:var(--dsw-alias-bg-hover,#f3f4f6);color:var(--dsw-alias-label-primary,#16181d)}',
          '.dsh-cai-icon:disabled{opacity:.4;cursor:default}',
          '.dsh-cai-pop-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}',
          '.dsh-cai-prompt-row{display:flex;align-items:flex-start;gap:10px;width:100%;padding:9px 10px;border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}',
          '.dsh-cai-prompt-row:hover{background:var(--dsw-alias-bg-hover,#f3f4f6);border-color:var(--dsw-alias-border-l2,#0000001a)}',
          '.dsh-cai-prompt-main{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:2px}',
          '.dsh-cai-prompt-title{font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
          '.dsh-cai-prompt-text{color:var(--dsw-alias-label-tertiary,#81858c);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
          '.dsh-cai-pop-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-top:1px solid var(--dsw-alias-border-l2,#0000001a);flex:0 0 auto;min-width:0}',
          '.dsh-cai-foot-hint{color:var(--dsw-alias-label-tertiary,#81858c);font-size:11px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
          '.dsh-cai-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16181d);font:500 12px/1 var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);cursor:pointer;white-space:nowrap}',
          '.dsh-cai-btn:hover:not(:disabled){background:var(--dsw-alias-bg-hover,#f3f4f6)}',
          '.dsh-cai-btn:disabled{opacity:.45;cursor:default}',
          '.dsh-cai-btn.primary{border-color:var(--dsw-alias-link,#4d6bfe);background:var(--dsw-alias-link,#4d6bfe);color:#fff}',
          '.dsh-cai-btn.primary:hover:not(:disabled){filter:brightness(.96);background:var(--dsw-alias-link,#4d6bfe)}',
          '.dsh-cai-btn.danger{color:#b42318;border-color:#f1c7c3;background:transparent}',
          '.dsh-cai-btn.small{height:26px;padding:0 8px;font-size:11px}',
          '.dsh-cai-review-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px 14px 0;display:flex;flex-direction:column;gap:8px}',
          '.dsh-cai-review-text{width:100%;min-height:180px;flex:1 1 auto;resize:vertical;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:10px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#16181d);padding:12px 13px;font:400 14px/1.75 var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);outline:none;box-sizing:border-box}',
          '.dsh-cai-review-text:focus{border-color:var(--dsw-alias-link,#4d6bfe);box-shadow:0 0 0 2px rgba(77,107,254,.14)}',
          '.dsh-cai-review-text:disabled{opacity:.65}',
          '.dsh-cai-loading{display:flex;align-items:center;gap:9px;padding:18px 4px;color:var(--dsw-alias-label-secondary,#61666b);font-size:13px}',
          '.dsh-cai-spinner{width:14px;height:14px;flex:0 0 auto;border-radius:50%;border:2px solid var(--dsw-alias-border-l3,#00000029);border-top-color:var(--dsw-alias-link,#4d6bfe);animation:dsh-cai-spin .8s linear infinite}',
          '@keyframes dsh-cai-spin{to{transform:rotate(360deg)}}',
          '.dsh-cai-note{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#81858c);display:flex;gap:6px;align-items:center;min-height:18px}',
          '.dsh-cai-error{font-size:12px;line-height:1.5;color:#b42318;background:#fef3f2;border:1px solid #fecdca;border-radius:8px;padding:7px 9px}',
          '.dsh-cai-web{margin:8px 0 0;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f8f9fb);font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,#61666b)}',
          '.dsh-cai-web[data-dsh-cai-web-ok="0"]{border-color:#fecdca;background:#fff5f3;color:#9a3412}',
          '.dsh-cai-web-head{font-weight:600;color:var(--dsw-alias-label-primary,#16181d)}',
          '.dsh-cai-web[data-dsh-cai-web-ok="0"] .dsh-cai-web-head{color:#9a3412}',
          '.dsh-cai-web-details{margin-top:4px}',
          '.dsh-cai-web-summary{cursor:pointer;color:var(--dsw-alias-label-secondary,#61666b);font-size:11px}',
          '.dsh-cai-web-list{margin:6px 0 0;padding:0 0 0 16px;display:flex;flex-direction:column;gap:5px}',
          '.dsh-cai-web-link{color:var(--dsw-alias-link,#4d6bfe);text-decoration:none;word-break:break-all}',
          '.dsh-cai-web-link:hover{text-decoration:underline}',
          '.dsh-cai-web-snippet{color:var(--dsw-alias-label-tertiary,#81858c);margin-top:1px}',
          '.dsh-cai-usage{margin:6px 0 0;padding:5px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-1,#f8f9fb);color:var(--dsw-alias-label-secondary,#61666b);font-size:11px;line-height:1.45;font-variant-numeric:tabular-nums}',
          '.dsh-cai-review-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px 12px;flex:0 0 auto;min-width:0}',
          '.dsh-cai-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto}',
          '.dsh-cai-editor-host{display:flex;flex-direction:column;min-height:0;flex:1 1 auto}',
          '.dsh-cai-editor{display:flex;flex-direction:column;gap:10px;min-width:0}',
          '.dsh-cai-editor-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:0 2px}',
          '.dsh-cai-editor-label{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-label-secondary,#61666b);font-size:12px;white-space:nowrap}',
          '.dsh-cai-select{height:28px;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:7px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#16181d);font:500 12px var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);padding:0 6px}',
          '.dsh-cai-editor-list{display:flex;flex-direction:column;gap:8px;min-width:0}',
          '.dsh-cai-editor-row{border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:10px;background:var(--dsw-alias-bg-base,#fafbfc);padding:8px;display:flex;flex-direction:column;gap:6px;min-width:0}',
          '.dsh-cai-editor-row-head{display:flex;align-items:center;gap:6px;min-width:0}',
          '.dsh-cai-editor-title{flex:1 1 auto;min-width:0;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:7px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16181d);font:500 12px var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);outline:none}',
          '.dsh-cai-editor-content{width:100%;min-height:62px;resize:vertical;border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:7px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16181d);padding:7px 8px;font:400 12px/1.55 var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);outline:none}',
          '.dsh-cai-editor-title:focus,.dsh-cai-editor-content:focus{border-color:var(--dsw-alias-link,#4d6bfe);box-shadow:0 0 0 2px rgba(77,107,254,.12)}',
          '.dsh-cai-editor-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:2px}',
          '.dsh-cai-popover .dsh-cai-editor-actions{position:sticky;bottom:-12px;z-index:2;margin:0 -12px -12px;padding:9px 12px 12px;background:var(--dsw-alias-bg-layer-2,#fff);border-top:1px solid var(--dsw-alias-border-l2,#0000001a)}',
          '.dsh-cai-editor-actions-right{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
          '.dsh-cai-empty{padding:14px 4px;color:var(--dsw-alias-label-tertiary,#81858c);font-size:12px;line-height:1.6;text-align:center}',
          '.dsh-cai-settings{display:flex;flex-direction:column;gap:16px;width:100%;max-width:720px;padding:2px 0 28px;color:var(--dsw-alias-label-primary,#16181d);font-family:var(--dsw-font-sans,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif)}',
          '.dsh-cai-settings h2{margin:0 0 4px;font-size:20px;font-weight:650;letter-spacing:0}',
          '.dsh-cai-settings h3{margin:0 0 3px;font-size:14px;font-weight:650;letter-spacing:0}',
          '.dsh-cai-settings p{margin:0;color:var(--dsw-alias-label-secondary,#61666b);font-size:12.5px;line-height:1.65}',
          '.dsh-cai-card{border:1px solid var(--dsw-alias-border-l2,#0000001a);border-radius:12px;background:var(--dsw-alias-bg-layer-2,#fff);padding:16px;display:flex;flex-direction:column;gap:12px;min-width:0}',
          '.dsh-cai-card ul{margin:0;padding-left:18px;color:var(--dsw-alias-label-secondary,#61666b);font-size:12.5px;line-height:1.75}',
          '@media (prefers-reduced-motion:reduce){.dsh-cai-spinner{animation:none}.dsh-cai-chip{transition:none}}',
          '@media (max-width:560px){.dsh-cai-notice{display:none}.dsh-cai-chip{padding:0 8px}.dsh-cai-review-foot{padding:8px 10px 10px}.dsh-cai-actions{gap:4px}}'
        ].join('\n');

        // ---------- Pure helpers (exported for tests) ----------
        function normalizeLineEndings(value) {
          return String(value == null ? '' : value).replace(/\r\n?/g, '\n');
        }

        function cloneSettings(value) {
          try { return JSON.parse(JSON.stringify(value)); } catch (_) { return { version: 1, revision: 0, insertMode: 'append', prompts: [] }; }
        }

        function normalizeClientSettings(raw) {
          var value = raw && typeof raw === 'object' ? raw : {};
          var prompts = Array.isArray(value.prompts) ? value.prompts : [];
          var cleaned = [];
          for (var i = 0; i < prompts.length && cleaned.length < MAX_PROMPTS; i++) {
            var item = prompts[i];
            if (!item || typeof item !== 'object') continue;
            var title = String(item.title == null ? '' : item.title).trim();
            var content = String(item.content == null ? '' : item.content).trim();
            if (!title || !content) continue;
            var id = typeof item.id === 'string' && item.id ? item.id : ('prompt-' + (i + 1));
            if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
            cleaned.push({
              id: id,
              title: title.slice(0, MAX_TITLE_LENGTH),
              content: content.slice(0, MAX_PROMPT_LENGTH)
            });
          }
          return {
            version: 1,
            revision: Number.isSafeInteger(value.revision) && value.revision >= 0 ? value.revision : 0,
            insertMode: value.insertMode === 'replace' ? 'replace' : 'append',
            prompts: cleaned
          };
        }

        function shortcutDigit(event) {
          if (!event) return 0;
          var primary = event.ctrlKey === true && !event.altKey && !event.shiftKey && !event.metaKey;
          var fallback = event.altKey === true && !event.ctrlKey && !event.shiftKey && !event.metaKey;
          if (!primary && !fallback) return 0;
          var match = /^Digit([1-9])$/.exec(event.code || '');
          if (match) return Number(match[1]);
          if (/^[1-9]$/.test(event.key || '')) return Number(event.key);
          return 0;
        }

        function isCjk(ch) {
          return /[\u3400-\u9FFF\uF900-\uFAFF]/.test(ch || '');
        }

        function joinContinuation(base, continuation) {
          var a = String(base == null ? '' : base);
          var b = String(continuation == null ? '' : continuation).replace(/^\s+/, function (m) { return m; });
          if (!a) return b.replace(/^\s+/, '');
          if (!b.trim()) return a;
          if (/\s$/.test(a) || /^\s/.test(b)) return a + b;
          var last = a.charAt(a.length - 1);
          var first = b.charAt(0);
          if (isCjk(last) || isCjk(first)) return a + b;
          if (/[.,!?;:，。！？；：、）】》」』”’]/.test(last)) return a + b;
          if (/[，。！？；：、）】》」』”’]/.test(first)) return a + b;
          return a + ' ' + b;
        }

        function applyOperationToDraft(operation, base, result) {
          if (operation === 'continue') return joinContinuation(base, result);
          return String(result == null ? '' : result);
        }

        function utf8Length(value) {
          var s = String(value == null ? '' : value);
          var count = 0;
          for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            if (code < 0x80) count += 1;
            else if (code < 0x800) count += 2;
            else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) { count += 4; i += 1; }
            else count += 3;
          }
          return count;
        }

        function sessionTermFromDraft(draft) {
          var text = String(draft == null ? '' : draft).split('\n').map(function (line) { return line.trim(); }).filter(Boolean).pop() || '';
          var match = /[A-Za-z0-9][A-Za-z0-9._+-]{1,23}/.exec(text.slice(-180));
          return match ? match[0].replace(/[._+-]+$/, '') : '';
}

        function sentenceIsMeta(sentence) {
          return /(缩写|缩略语|多义|歧义|不唯一|不是唯一|各有所指|读者|写作者|首字母|代号|编码|误解|误读|不要想当然|不能想当然|不要凭空|多个缩写|另一种解释|另一种含义|具体含义|视语境|看语境|取决于[^。]{0,8}语境|哪种领域|哪个领域|哪个语境)/i.test(sentence);
}

        // Only short user-written domain hints; never assistant analysis or meta commentary about the word itself.
        function collectSessionContext(draft) {
          try {
            if (typeof document === 'undefined') return '';
            var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-chat-flow-kind]'));
            if (!nodes.length) return '';
            var term = sessionTermFromDraft(draft);
            var maxSentences = term ? 2 : 1;
            var budget = 700;
            var parts = [];
            var chars = 0;
            for (var i = nodes.length - 1; i >= 0 && parts.length < maxSentences; i--) {
              var el = nodes[i];
              if ((el.getAttribute('data-chat-flow-kind') || '') !== 'user') continue;
              var text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
              if (!text) continue;
              var sentences = text.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [text];
              for (var j = sentences.length - 1; j >= 0 && parts.length < maxSentences; j--) {
                var sentence = String(sentences[j]).trim();
                if (sentence.length < 6 || sentence.length > 240) continue;
                if (term && sentence.toLowerCase().indexOf(term.toLowerCase()) < 0) continue;
                if (sentenceIsMeta(sentence)) continue;
                var block = '用户：' + sentence;
                var room = budget - chars - 1;
                if (room < 30) break;
                if (block.length > room) block = block.slice(0, room) + '…';
                parts.unshift(block);
                chars += block.length + 1;
              }
              if (!term) break;
            }
            return parts.join('\n');
          } catch (_) { return ''; }
        }

        function currentSessionId() {
          try {
            if (typeof document === 'undefined') return '';
            var el = document.querySelector('[data-conversation-session]');
            var id = el ? String(el.getAttribute('data-conversation-session') || '').trim() : '';
            return /^[A-Za-z0-9_.:-]{1,200}$/.test(id) ? id : '';
          } catch (_) { return ''; }
        }

        function formatTokenCount(value) {
          var number = Number(value);
          if (!Number.isFinite(number) || number <= 0) return '';
          if (number >= 1000) return (number / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
          return String(Math.round(number));
        }

        function tokenUsageText(usage) {
          if (!usage || !usage.hasUsage) return '';
          var input = Number(usage.inputTokens) || 0;
          var output = Number(usage.outputTokens) || 0;
          var cacheRead = Number(usage.cacheReadTokens) || 0;
          var cacheWrite = Number(usage.cacheWriteTokens) || 0;
          var reasoning = Number(usage.reasoningTokens) || 0;
          var total = Number(usage.totalTokens) || 0;
          if (!total) total = input + output + cacheRead + cacheWrite;
          var parts = [];
          if (input || cacheRead || cacheWrite) parts.push('输入 ' + formatTokenCount(input + cacheRead + cacheWrite) + (cacheRead ? '（缓存 ' + formatTokenCount(cacheRead) + '）' : ''));
          if (output) parts.push('输出 ' + formatTokenCount(output));
          if (reasoning) parts.push('思考 ' + formatTokenCount(reasoning));
          if (total) parts.push('总计 ' + formatTokenCount(total) + ' tokens');
          return parts.length ? ('模型用量：' + parts.join(' · ')) : '';
        }

        function promptMap(prompts) {
          var map = Object.create(null);
          (prompts || []).forEach(function (item) { if (item && item.id) map[item.id] = item; });
          return map;
        }

        function samePrompt(a, b) {
          if (!a || !b) return a === b;
          return a.title === b.title && a.content === b.content;
        }

        function sameOrder(a, b) {
          if (a.length !== b.length) return false;
          for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
          return true;
        }

        function relativeOrderChanged(baseOrder, sideOrder) {
          var sideSet = Object.create(null);
          sideOrder.forEach(function (id) { sideSet[id] = true; });
          var baseRestricted = baseOrder.filter(function (id) { return sideSet[id] === true; });
          var sideRestricted = sideOrder.filter(function (id) { return baseOrder.indexOf(id) >= 0; });
          return !sameOrder(baseRestricted, sideRestricted);
        }

        // Three-way merge: local and remote edits to different prompts/fields survive together.
        // If both sides changed the same prompt/field differently (or reordered differently), return a conflict.
        function mergeSettings(base, local, remote) {
          var b = normalizeClientSettings(base);
          var l = normalizeClientSettings(local);
          var r = normalizeClientSettings(remote);
          var conflicts = [];
          var insertMode;
          var localModeChanged = l.insertMode !== b.insertMode;
          var remoteModeChanged = r.insertMode !== b.insertMode;
          if (localModeChanged && remoteModeChanged && l.insertMode !== r.insertMode) conflicts.push('注入方式');
          else if (localModeChanged) insertMode = l.insertMode;
          else if (remoteModeChanged) insertMode = r.insertMode;
          else insertMode = b.insertMode;

          var bm = promptMap(b.prompts), lm = promptMap(l.prompts), rm = promptMap(r.prompts);
          var ids = [], seen = Object.create(null);
          [b.prompts, l.prompts, r.prompts].forEach(function (list) {
            list.forEach(function (item) { if (!seen[item.id]) { seen[item.id] = true; ids.push(item.id); } });
          });
          var merged = Object.create(null);
          ids.forEach(function (id) {
            var bi = bm[id], li = lm[id], ri = rm[id];
            var localChanged = !samePrompt(li, bi);
            var remoteChanged = !samePrompt(ri, bi);
            if (!localChanged && !remoteChanged) { if (bi) merged[id] = bi; return; }
            if (localChanged && !remoteChanged) { if (li) merged[id] = li; return; }
            if (!localChanged && remoteChanged) { if (ri) merged[id] = ri; return; }
            if (samePrompt(li, ri)) { if (li) merged[id] = li; return; }
            conflicts.push((li && li.title) || (ri && ri.title) || id);
            if (li) merged[id] = li;
          });

          var baseOrder = [], localOrder = [], remoteOrder = [];
          b.prompts.forEach(function (item) { if (merged[item.id]) baseOrder.push(item.id); });
          l.prompts.forEach(function (item) { if (merged[item.id]) localOrder.push(item.id); });
          r.prompts.forEach(function (item) { if (merged[item.id]) remoteOrder.push(item.id); });
          var localReordered = relativeOrderChanged(baseOrder, localOrder);
          var remoteReordered = relativeOrderChanged(baseOrder, remoteOrder);
          var order = [];
          if (localReordered && !remoteReordered) {
            order = localOrder.slice();
            remoteOrder.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
          } else if (!localReordered && remoteReordered) {
            order = remoteOrder.slice();
            localOrder.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
          } else if (localReordered && remoteReordered) {
            if (sameOrder(localOrder, remoteOrder)) order = localOrder.slice();
            else { conflicts.push('Prompt 顺序'); order = remoteOrder.slice(); }
          } else {
            order = baseOrder.slice();
            remoteOrder.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
            localOrder.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
          }
          if (conflicts.length) return { ok: false, conflicts: conflicts, settings: null };
          var prompts = [];
          order.forEach(function (id) { var item = merged[id]; if (item) prompts.push({ id: item.id, title: item.title, content: item.content }); });
          return { ok: true, conflicts: [], settings: { version: 1, revision: r.revision, insertMode: insertMode, prompts: prompts } };
        }

        function validateSettingsClient(settings) {
          if (!settings || typeof settings !== 'object') return '设置格式不正确。';
          if (!Array.isArray(settings.prompts)) return 'prompts 必须是数组。';
          if (settings.prompts.length > MAX_PROMPTS) return '最多保存 ' + MAX_PROMPTS + ' 条快捷 Prompt。';
          var seen = Object.create(null);
          for (var i = 0; i < settings.prompts.length; i++) {
            var item = settings.prompts[i] || {};
            var title = String(item.title == null ? '' : item.title).trim();
            var content = String(item.content == null ? '' : item.content).trim();
            if (!title) return '第 ' + (i + 1) + ' 条捷径缺少名称。';
            if (!content) return '第 ' + (i + 1) + ' 条捷径缺少 Prompt 内容。';
            if (title.length > MAX_TITLE_LENGTH) return '第 ' + (i + 1) + ' 条名称不能超过 ' + MAX_TITLE_LENGTH + ' 个字符。';
            if (utf8Length(title) > MAX_TITLE_BYTES) return '第 ' + (i + 1) + ' 条名称不能超过 ' + MAX_TITLE_BYTES + ' 字节。';
            if (content.length > MAX_PROMPT_LENGTH) return '第 ' + (i + 1) + ' 条内容不能超过 ' + MAX_PROMPT_LENGTH + ' 个字符。';
            if (utf8Length(content) > MAX_PROMPT_BYTES) return '第 ' + (i + 1) + ' 条内容不能超过 ' + MAX_PROMPT_BYTES + ' 字节。';
            if (!item.id) return '第 ' + (i + 1) + ' 条 ID 缺失。';
            if (item.id === '__proto__' || item.id === 'constructor' || item.id === 'prototype') return '第 ' + (i + 1) + ' 条使用了保留 ID。';
            if (seen[item.id]) return '第 ' + (i + 1) + ' 条 ID 重复。';
            seen[item.id] = true;
          }
          if (settings.insertMode !== 'append' && settings.insertMode !== 'replace') return '注入方式不正确。';
          if (utf8Length(JSON.stringify(settings)) > MAX_STORE_BYTES) return '快捷 Prompt 总大小超过 ' + MAX_STORE_BYTES + ' 字节限制。';
          return '';
        }

        function insertPromptIntoDraft(inputActions, draft, prompt, mode) {
          if (!inputActions || typeof inputActions.setDraft !== 'function') return false;
          var current = String(draft == null ? '' : draft);
          if (mode === 'replace' || !current.trim()) {
            inputActions.setDraft(prompt);
            return true;
          }
          var span = typeof inputActions.captureInsertion === 'function' ? inputActions.captureInsertion() : null;
          if (!span || typeof inputActions.insertText !== 'function') return false;
          var prefix = /\n[ \t]*$/.test(current) ? '' : '\n\n';
          return inputActions.insertText(prefix + prompt, span) !== false;
        }

        function clamp(value, min, max) {
          return Math.max(min, Math.min(max, value));
        }

        function panelPosition(anchor, width, desiredHeight, vw, vh, gap) {
          var viewportW = vw || 1024;
          var viewportH = vh || 768;
          var g = gap == null ? 6 : gap;
          var w = Math.min(width, Math.max(240, viewportW - 24));
          if (!anchor) {
            return { style: { left: 12, right: 12, bottom: 12, maxHeight: Math.max(180, viewportH - 24) }, placement: 'fallback' };
          }
          var above = anchor.top - g;
          var below = viewportH - anchor.bottom - g;
          var left = clamp(anchor.left + (anchor.width - w) / 2, 12, Math.max(12, viewportW - w - 12));
          if (above >= Math.min(desiredHeight, 220) || above >= below) {
            return {
              placement: 'above',
              style: { left: left, width: w, bottom: Math.max(12, viewportH - anchor.top + g), maxHeight: Math.max(140, Math.min(desiredHeight, above)) }
            };
          }
          return {
            placement: 'below',
            style: { left: left, width: w, top: Math.max(12, anchor.bottom + g), maxHeight: Math.max(140, Math.min(desiredHeight, below)) }
          };
        }

        function friendlyError(error) {
          if (error && typeof error.message === 'string' && error.message.trim()) {
            if (error.name === 'AbortError') return '';
            return error.message.trim();
          }
          return '操作失败，请稍后重试。';
        }

        function focusComposer() {
          try {
            var el = document.querySelector('[data-composer-seat] [contenteditable="true"]');
            if (el && typeof el.focus === 'function') el.focus({ preventScroll: true });
          } catch (_) {}
        }

        function ensureStyle() {
          if (typeof document === 'undefined') return;
          var old = document.querySelector('style[' + 'data-dsh-composer-ai-style' + ']');
          if (old && old.parentNode) old.parentNode.removeChild(old);
          var style = document.createElement('style');
          style.setAttribute('data-dsh-composer-ai-style', '');
          style.textContent = STYLE_TEXT;
          (document.head || document.documentElement).appendChild(style);
        }

        // ---------- Shared prompt store ----------
        function rpcCall(connection, endpoint, payload, signal) {
          return Promise.resolve().then(function () {
            return connection.rpc.call(RPC_CHANNEL, endpoint, payload || {}, signal);
          }).then(function (result) {
            if (!result || result.ok !== true) {
              var info = result && result.error ? result.error : {};
              var err = new Error(info.message || '请求失败');
              err.code = info.code || 'composer-ai/rpc-failed';
              throw err;
            }
            return result.value;
          });
        }

        function createPluginStore(connection) {
          var snapshot = { ready: false, status: 'idle', data: { version: 1, revision: 0, insertMode: 'append', prompts: [] }, error: '', saving: false };
          var listeners = new Set();
          var inflight = null;
          function emit(patch) {
            snapshot = Object.assign({}, snapshot, patch);
            listeners.forEach(function (fn) { try { fn(); } catch (_) {} });
          }
          function ensure(force) {
            if (inflight && !force) return inflight;
            emit({ status: snapshot.ready ? 'refreshing' : 'loading', error: '' });
            var call = rpcCall(connection, 'prompts/get', {}).then(function (value) {
              var data = normalizeClientSettings(value);
              emit({ ready: true, status: 'ready', data: data, error: '' });
              return data;
            }).catch(function (error) {
              emit({ status: snapshot.ready ? 'ready' : 'error', error: friendlyError(error) || '无法读取快捷 Prompt。' });
              throw error;
            });
            inflight = call;
            call.then(function () { if (inflight === call) inflight = null; }, function () { if (inflight === call) inflight = null; });
            return call;
          }
          function save(next, expectedRevision) {
            emit({ saving: true });
            var revision = Number.isSafeInteger(expectedRevision) ? expectedRevision : snapshot.data.revision;
            return rpcCall(connection, 'prompts/save', { settings: cloneSettings(next), expectedRevision: revision }).then(function (value) {
              var data = normalizeClientSettings(value);
              emit({ ready: true, status: 'ready', data: data, error: '', saving: false });
              return data;
            }).catch(function (error) {
              emit({ saving: false });
              throw error;
            });
          }
          return {
            getSnapshot: function () { return snapshot; },
            subscribe: function (fn) { listeners.add(fn); return function () { listeners.delete(fn); }; },
            ensure: ensure,
            save: save,
            _setForTest: function (patch) { emit(patch); }
          };
        }

        function useStore(store) {
          var pair = useState(function () { return store.getSnapshot(); });
          var snapshot = pair[0];
          var setSnapshot = pair[1];
          useEffect(function () {
            setSnapshot(store.getSnapshot());
            return store.subscribe(function () { setSnapshot(store.getSnapshot()); });
          }, [store]);
          return snapshot;
        }

        function useComposerAnchor(open) {
          var pair = useState(null);
          var anchor = pair[0];
          var setAnchor = pair[1];
          useEffect(function () {
            if (!open) { setAnchor(null); return; }
            var raf = 0;
            var observer = null;
            function measure() {
              window.cancelAnimationFrame(raf);
              raf = window.requestAnimationFrame(function () {
                var seat = document.querySelector('[data-composer-seat]');
                if (!seat) { setAnchor(null); return; }
                var r = seat.getBoundingClientRect();
                setAnchor({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, vw: window.innerWidth, vh: window.innerHeight });
              });
            }
            measure();
            window.addEventListener('resize', measure);
            window.addEventListener('scroll', measure, true);
            var seat = document.querySelector('[data-composer-seat]');
            if (seat && typeof ResizeObserver === 'function') {
              observer = new ResizeObserver(measure);
              observer.observe(seat);
            }
            return function () {
              window.cancelAnimationFrame(raf);
              window.removeEventListener('resize', measure);
              window.removeEventListener('scroll', measure, true);
              if (observer) observer.disconnect();
            };
          }, [open]);
          return anchor;
        }

        function reloadLatestSettings(store) {
          return store.ensure(true).then(function () { return cloneSettings(store.getSnapshot().data); });
        }

        // ---------- Prompt editor ----------
        function PromptEditor(props) {
          var store = props.store;
          var compact = !!props.compact;
          var snapshot = useStore(store);
          var baseRef = useRef(cloneSettings(snapshot.data));
          var mergeBlockedPair = useState(false);
          var mergeBlocked = mergeBlockedPair[0];
          var setMergeBlocked = mergeBlockedPair[1];
          var initial = useState(function () { return cloneSettings(snapshot.data); });
          var draft = initial[0];
          var setDraft = initial[1];
          var dirtyPair = useState(false);
          var dirty = dirtyPair[0];
          var setDirty = dirtyPair[1];
          var errorPair = useState('');
          var error = errorPair[0];
          var setError = errorPair[1];
          var noticePair = useState('');
          var notice = noticePair[0];
          var setNotice = noticePair[1];
          var savingPair = useState(false);
          var saving = savingPair[0];
          var setSaving = savingPair[1];

          useEffect(function () {
            if (!dirty) {
              var fresh = cloneSettings(snapshot.data);
              baseRef.current = cloneSettings(fresh);
              setDraft(fresh);
            }
          }, [snapshot.data]);

          function change(next) {
            setDraft(next);
            setDirty(true);
            setError('');
            setNotice('');
          }
          function patchPrompt(index, patch) {
            var prompts = draft.prompts.map(function (item, i) { return i === index ? Object.assign({}, item, patch) : item; });
            change(Object.assign({}, draft, { prompts: prompts }));
          }
          function addPrompt() {
            if (draft.prompts.length >= MAX_PROMPTS) return;
            var prompts = draft.prompts.concat([{
              id: 'prompt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
              title: '',
              content: ''
            }]);
            change(Object.assign({}, draft, { prompts: prompts }));
          }
          function removePrompt(index) {
            var prompts = draft.prompts.filter(function (_, i) { return i !== index; });
            change(Object.assign({}, draft, { prompts: prompts }));
          }
          function movePrompt(index, delta) {
            var target = index + delta;
            if (target < 0 || target >= draft.prompts.length) return;
            var prompts = draft.prompts.slice();
            var moved = prompts[index]; prompts[index] = prompts[target]; prompts[target] = moved;
            change(Object.assign({}, draft, { prompts: prompts }));
          }
          function resetDraft() {
            if (saving) return;
            if (mergeBlocked) {
              // Fail-closed reload: only after ensure(true) succeeds may we refresh base, clear the block and enable save.
              setSaving(true);
              setError('');
              setNotice('');
              reloadLatestSettings(store).then(function (fresh) {
                baseRef.current = cloneSettings(fresh);
                setDraft(fresh);
                setDirty(false);
                setMergeBlocked(false);
                setSaving(false);
                setNotice('已载入最新版本');
              }).catch(function () {
                setSaving(false);
                setMergeBlocked(true);
                setNotice('');
                setError('载入最新版本失败，保存仍被禁用。请检查连接后重试。');
              });
              return;
            }
            var fresh = cloneSettings(snapshot.data);
            baseRef.current = cloneSettings(fresh);
            setDraft(fresh);
            setDirty(false);
            setError('');
            setNotice('');
          }
          function save() {
            if (mergeBlocked) { setError('请先点“载入最新”载入最新版本，再进行保存。'); return; }
            var problem = validateSettingsClient(draft);
            if (problem) { setError(problem); setNotice(''); return; }
            setSaving(true);
            setError('');
            setNotice('');
            store.save(draft, snapshot.data.revision).then(function (saved) {
              setSaving(false);
              baseRef.current = cloneSettings(saved);
              setDraft(cloneSettings(saved));
              setDirty(false);
              setMergeBlocked(false);
              setNotice('已保存，全局生效');
              if (typeof props.onSaved === 'function') props.onSaved(saved);
            }).catch(function (err) {
              setSaving(false);
              if (err && err.code === 'composer-ai/conflict') {
                // Rebase our local edits onto the latest store: different fields merge automatically,
                // same-field conflicts block blind overwrite and keep the local draft for review.
                store.ensure(true).then(function () {
                  var remote = store.getSnapshot().data;
                  var merged = mergeSettings(baseRef.current || remote, draft, remote);
                  if (merged.ok) {
                    baseRef.current = cloneSettings(remote);
                    setDraft(cloneSettings(merged.settings));
                    setDirty(true);
                    setMergeBlocked(false);
                    setError('');
                    setNotice('已自动合并另一处的修改，请核对后再次点击“保存全局”。');
                  } else {
                    setNotice('');
                    setError('无法自动合并：另一处也修改了 ' + merged.conflicts.join('、') + '。你的编辑已保留；请先复制需要的文本。点“载入最新”将丢弃本地冲突版本并重新加载最新版本。');
                    setMergeBlocked(true);
                  }
                }).catch(function () {
                  setError('快捷 Prompt 已在另一处更新。请稍后重试。');
                });
                return;
              }
              setError(friendlyError(err) || '保存失败，请重试。');
            });
          }

          var editor = h('div', { className: 'dsh-cai-editor' + (compact ? ' compact' : ''), 'data-dsh-cai-editor': '' },
            h('div', { className: 'dsh-cai-editor-top' },
              h('label', { className: 'dsh-cai-editor-label' }, '注入方式',
                h('select', {
                  className: 'dsh-cai-select',
                  'data-dsh-cai-insert-mode': '',
                  value: draft.insertMode,
                  disabled: saving,
                  'aria-label': '快捷 Prompt 注入方式',
                  onChange: function (e) { change(Object.assign({}, draft, { insertMode: e.target.value === 'replace' ? 'replace' : 'append' })); }
                },
                  h('option', { value: 'append' }, '追加到当前草稿'),
                  h('option', { value: 'replace' }, '替换当前草稿')
                )
              ),
              h('span', { className: 'dsh-cai-foot-hint' }, compact ? 'Ctrl+1…9 按顺序对应' : '按顺序对应 Ctrl+1 到 Ctrl+9，最多 9 条')
            ),
            draft.prompts.length === 0
              ? h('div', { className: 'dsh-cai-empty' }, '还没有快捷 Prompt。点“添加 Prompt”写一条；保存后所有会话都能用。')
              : h('div', { className: 'dsh-cai-editor-list' }, draft.prompts.map(function (item, index) {
                  return h('div', { className: 'dsh-cai-editor-row', 'data-dsh-cai-editor-row': index, key: item.id },
                    h('div', { className: 'dsh-cai-editor-row-head' },
                      h('span', { className: 'dsh-cai-kbd' }, 'Ctrl+' + (index + 1)),
                      h('input', {
                        className: 'dsh-cai-editor-title',
                        'data-dsh-cai-title-input': index,
                        value: item.title,
                        maxLength: MAX_TITLE_LENGTH,
                        placeholder: '名称（比如：精简总结）',
                        'aria-label': '快捷 Prompt ' + (index + 1) + ' 名称',
                        disabled: saving,
                        onChange: function (e) { patchPrompt(index, { title: e.target.value }); }
                      }),
                      h('button', { className: 'dsh-cai-icon', type: 'button', title: '上移', 'aria-label': '上移 Prompt ' + (index + 1), disabled: saving || index === 0, onClick: function () { movePrompt(index, -1); } }, '↑'),
                      h('button', { className: 'dsh-cai-icon', type: 'button', title: '下移', 'aria-label': '下移 Prompt ' + (index + 1), disabled: saving || index === draft.prompts.length - 1, onClick: function () { movePrompt(index, 1); } }, '↓'),
                      h('button', { className: 'dsh-cai-icon', type: 'button', title: '删除', 'aria-label': '删除 Prompt ' + (index + 1), disabled: saving, onClick: function () { removePrompt(index); } }, '×')
                    ),
                    h('textarea', {
                      className: 'dsh-cai-editor-content',
                      'data-dsh-cai-content-input': index,
                      value: item.content,
                      maxLength: MAX_PROMPT_LENGTH,
                      rows: compact ? 2 : 3,
                      placeholder: '点 Ctrl+' + (index + 1) + ' 时要注入的 Prompt 内容…',
                      'aria-label': '快捷 Prompt ' + (index + 1) + ' 内容',
                      disabled: saving,
                      onChange: function (e) { patchPrompt(index, { content: e.target.value }); }
                    })
                  );
                })),
            error ? h('div', { className: 'dsh-cai-error', role: 'alert' }, error) : null,
            h('div', { className: 'dsh-cai-editor-actions' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-add-prompt': '', disabled: saving || draft.prompts.length >= MAX_PROMPTS, onClick: addPrompt }, '＋ 添加 Prompt'),
                notice ? h('span', { className: 'dsh-cai-note', role: 'status' }, notice) : (dirty ? h('span', { className: 'dsh-cai-note' }, '有未保存修改') : null)
              ),
              h('div', { className: 'dsh-cai-editor-actions-right' },
                compact ? h(React.Fragment, null,
                  mergeBlocked ? h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-editor-reset': '', disabled: saving, title: '丢弃本地冲突版本，重新加载最新版本', onClick: resetDraft }, '载入最新') : null,
                  h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-editor-cancel': '', disabled: saving, onClick: function () { setDirty(false); if (typeof props.onCancel === 'function') props.onCancel(); } }, '返回列表')
                ) : h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-editor-reset': '', disabled: saving || (!dirty && !mergeBlocked), title: mergeBlocked ? '丢弃本地冲突版本，重新加载最新版本' : '丢弃未保存修改并恢复当前设置', onClick: resetDraft }, mergeBlocked ? '载入最新' : '撤销修改'),
                h('button', { className: 'dsh-cai-btn small primary', type: 'button', 'data-dsh-cai-save': '', disabled: saving || mergeBlocked, onClick: save }, saving ? '保存中…' : '保存全局')
              )
            )
          );
          return editor;
        }

        // ---------- Quick prompt popover ----------
        function QuickPromptPopover(props) {
          var open = props.open;
          var anchor = props.anchor;
          var store = props.store;
          var snapshot = useStore(store);
          var editingPair = useState(false);
          var editing = editingPair[0];
          var setEditing = editingPair[1];
          var popRef = props.popRef;
          useEffect(function () { if (!open) setEditing(false); }, [open]);
          if (!open) return null;
          var pos = panelPosition(anchor, 520, 560, anchor && anchor.vw || window.innerWidth, anchor && anchor.vh || window.innerHeight, 6);
          var style = Object.assign({}, pos.style);
          var header = h('div', { className: 'dsh-cai-panel-head' },
            h('div', { className: 'dsh-cai-panel-title' }, editing ? '编辑快捷 Prompt' : '快捷 Prompt', h('span', { className: 'dsh-cai-panel-sub' }, editing ? '保存后全局生效' : 'Ctrl+1…9 直接注入')),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } },
              !editing ? h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-open-editor': '', onClick: function () { setEditing(true); } }, '编辑') : null,
              h('button', { className: 'dsh-cai-icon', type: 'button', title: '关闭', 'aria-label': '关闭快捷 Prompt', 'data-dsh-cai-pop-close': '', onClick: props.onClose }, '×')
            )
          );
          var body;
          var foot = null;
          if (editing) {
            body = h('div', { className: 'dsh-cai-pop-body' },
              snapshot.ready ? h(PromptEditor, { store: store, compact: true, onCancel: function () { setEditing(false); } }) : h('div', { className: 'dsh-cai-empty' }, '正在读取设置…')
            );
          } else if (!snapshot.ready && snapshot.status === 'loading') {
            body = h('div', { className: 'dsh-cai-pop-body' }, h('div', { className: 'dsh-cai-loading' }, h('span', { className: 'dsh-cai-spinner' }), '正在读取快捷 Prompt…'));
          } else if (!snapshot.ready && snapshot.status === 'error') {
            body = h('div', { className: 'dsh-cai-pop-body' },
              h('div', { className: 'dsh-cai-error', role: 'alert' }, snapshot.error || '无法读取快捷 Prompt。'),
              h('div', null, h('button', { className: 'dsh-cai-btn small', type: 'button', onClick: function () { store.ensure(true).catch(function () {}); } }, '重试'))
            );
          } else {
            var prompts = snapshot.data.prompts || [];
            body = h('div', { className: 'dsh-cai-pop-body' },
              prompts.length === 0
                ? h('div', { className: 'dsh-cai-empty' }, '还没有快捷 Prompt。点右上角“编辑”添加并保存。')
                : prompts.map(function (item, index) {
                    return h('button', {
                      type: 'button',
                      className: 'dsh-cai-prompt-row',
                      'data-dsh-cai-prompt-row': index,
                      title: '注入这条 Prompt（Ctrl+' + (index + 1) + '）',
                      onClick: function () { props.onInject(item); }
                    },
                      h('span', { className: 'dsh-cai-kbd' }, 'Ctrl+' + (index + 1)),
                      h('span', { className: 'dsh-cai-prompt-main' },
                        h('span', { className: 'dsh-cai-prompt-title' }, item.title),
                        h('span', { className: 'dsh-cai-prompt-text' }, item.content)
                      )
                    );
                  })
            );
            foot = h('div', { className: 'dsh-cai-pop-foot' },
              h('span', { className: 'dsh-cai-foot-hint' }, '注入：' + (snapshot.data.insertMode === 'replace' ? '替换草稿' : '追加到草稿') + ' · 也可在设置 → Composer AI 管理'),
              h('button', { className: 'dsh-cai-btn small', type: 'button', 'data-dsh-cai-open-editor': '', onClick: function () { setEditing(true); } }, '编辑')
            );
          }
          return createPortal(h('div', {
            className: 'dsh-cai-popover',
            role: 'dialog',
            'aria-label': '快捷 Prompt',
            'data-dsh-cai-root': '',
            'data-dsh-cai-popover': '',
            ref: popRef,
            style: style
          }, header, body, foot), document.body);
        }

        // ---------- AI review overlay ----------
        function ReviewPanel(props) {
          var review = props.review;
          var anchor = props.anchor;
          var pos = panelPosition(anchor, 680, 480, anchor && anchor.vw || window.innerWidth, anchor && anchor.vh || window.innerHeight, 8);
          var title = review.operation === 'continue' ? '续写' : '润色';
          var stageText = review.stage === 'searching' ? '正在联网核实…' : (review.stage === 'starting' ? '准备生成…' : '正在生成…');
          var sub = review.loading ? stageText : (review.stopped ? '已停止 · 可修改后点“继续写”' : (review.truncated ? '已达到长度上限，可重写或手动补充' : '原文暂未修改，审阅后再决定'));
          var hasText = !!String(review.result || '').trim();
          var web = review.web;
          var webBox = null;
          if (web && !web.disabled && !review.loading) {
            var webSources = Array.isArray(web.sources) ? web.sources : [];
            var webHead = web.ok ? ('联网核实：' + (Array.isArray(web.queries) ? web.queries.length : 0) + ' 组查询 · ' + webSources.length + ' 条来源') : ('联网核实未完成：' + (web.note || '不可用') + '，请核对术语');
            webBox = h('div', { className: 'dsh-cai-web', 'data-dsh-cai-web': '', 'data-dsh-cai-web-ok': web.ok ? '1' : '0' },
              h('div', { className: 'dsh-cai-web-head' }, webHead),
              webSources.length ? h('details', { className: 'dsh-cai-web-details' },
                h('summary', { className: 'dsh-cai-web-summary' }, '查看来源（搜索摘要是外部内容，请核对）'),
                h('ul', { className: 'dsh-cai-web-list' }, webSources.map(function (source, index) {
                  return h('li', { key: 'web-' + index, className: 'dsh-cai-web-item', 'data-dsh-cai-web-item': '' },
                    h('a', { className: 'dsh-cai-web-link', 'data-dsh-cai-web-link': '', href: source.url, target: '_blank', rel: 'noreferrer noopener' }, source.title || source.url),
                    source.snippet ? h('div', { className: 'dsh-cai-web-snippet' }, source.snippet) : null
                  );
                }))
              ) : null
            );
          }
          var usageText = tokenUsageText(review.usage);
          var body;
          if (review.loading && !hasText) {
            body = h('div', { className: 'dsh-cai-loading', 'data-dsh-cai-streaming': '' }, h('span', { className: 'dsh-cai-spinner' }), stageText);
          } else {
            body = h('textarea', {
              className: 'dsh-cai-review-text',
              'data-dsh-cai-review-text': '',
              value: review.result || '',
              readOnly: !!review.loading,
              placeholder: review.error ? '生成没有返回结果，可以点“重写”再试。' : '生成的文本会显示在这里，你可以先修改…',
              'aria-label': title + '结果',
              spellCheck: false,
              onChange: function (e) { props.onResultChange(e.target.value); }
            });
          }
          var actionButtons = [
            h('button', { key: 'discard', className: 'dsh-cai-btn', type: 'button', 'data-dsh-cai-review-discard': '', onClick: props.onDiscard, title: '关闭窗口，输入框保持原样（Esc）' }, '丢弃')
          ];
          if (review.loading) {
            actionButtons.push(h('button', { key: 'stop', className: 'dsh-cai-btn', type: 'button', 'data-dsh-cai-review-stop': '', onClick: props.onStop, title: '停止生成并保留已输出的文字；停后可修改再继续写' }, '停止'));
          } else {
            actionButtons.push(h('button', { key: 'retry', className: 'dsh-cai-btn', type: 'button', 'data-dsh-cai-review-retry': '', onClick: props.onRetry, title: '重新从原草稿生成，丢弃当前结果' }, '重写'));
            actionButtons.push(h('button', { key: 'continue', className: 'dsh-cai-btn', type: 'button', 'data-dsh-cai-review-continue': '', disabled: !hasText, onClick: props.onContinueFromReview, title: '从当前编辑后的结果接着写，保留你的修改' }, '继续写'));
          }
          actionButtons.push(h('button', { key: 'apply', className: 'dsh-cai-btn primary', type: 'button', 'data-dsh-cai-review-apply': '', disabled: review.loading || !hasText || !review.operation, onClick: props.onApply }, '应用'));
          var foot = h('div', { className: 'dsh-cai-review-foot' },
            h('span', { className: 'dsh-cai-note' }, hasText ? ((review.loading ? '已输出 ' : '结果 ') + String(review.result).length + ' 字') : ' '),
            h('div', { className: 'dsh-cai-actions' }, actionButtons)
          );
          return createPortal(h('div', {
            className: 'dsh-cai-review',
            role: 'dialog',
            'aria-label': title + '结果审阅',
            'aria-modal': 'false',
            'data-dsh-cai-root': '',
            'data-dsh-cai-review': review.operation,
            'data-dsh-cai-review-loading': review.loading ? '1' : '0',
            'data-dsh-cai-review-stopped': review.stopped ? '1' : '0',
            style: Object.assign({}, pos.style)
          },
            h('div', { className: 'dsh-cai-panel-head' },
              h('div', { className: 'dsh-cai-panel-title' }, h('span', { 'aria-hidden': 'true' }, review.operation === 'continue' ? '↪' : '✦'), title, h('span', { className: 'dsh-cai-panel-sub' }, sub)),
              h('button', { className: 'dsh-cai-icon', type: 'button', title: '丢弃并关闭', 'aria-label': '丢弃并关闭', 'data-dsh-cai-review-close': '', onClick: props.onDiscard }, '×')
            ),
            h('div', { className: 'dsh-cai-review-body' },
              review.error ? h('div', { className: 'dsh-cai-error', role: 'alert' }, review.error) : null,
              body,
              usageText ? h('div', { className: 'dsh-cai-usage', 'data-dsh-cai-usage': '', 'data-dsh-cai-usage-output': String(Number(review.usage && review.usage.outputTokens) || 0), title: '仅统计写作模型调用，不含联网搜索内部辅助调用' }, usageText) : null,
              webBox
            ),
            foot
          ), document.body);
        }

        // ---------- Settings page ----------
        function createSettingsComponent(store) {
          return function ComposerAiSettings() {
            var snapshot = useStore(store);
            useEffect(function () { if (!snapshot.ready) store.ensure().catch(function () {}); }, []);
            var quickCard;
            if (!snapshot.ready && (snapshot.status === 'loading' || snapshot.status === 'idle')) {
              quickCard = h('div', { className: 'dsh-cai-loading' }, h('span', { className: 'dsh-cai-spinner' }), '正在读取快捷 Prompt…');
            } else if (!snapshot.ready) {
              quickCard = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                h('div', { className: 'dsh-cai-error', role: 'alert' }, snapshot.error || '无法读取快捷 Prompt。'),
                h('div', null, h('button', { className: 'dsh-cai-btn', type: 'button', onClick: function () { store.ensure(true).catch(function () {}); } }, '重试'))
              );
            } else {
              quickCard = h(PromptEditor, { store: store });
            }
            return h('div', { className: 'dsh-cai-settings', 'data-dsh-cai-root': '', 'data-dsh-cai-settings': '' },
              h('div', null,
                h('h2', null, 'Composer AI'),
                h('p', null, '输入框上沿的「润色」「续写」按钮会先在浮动审阅框里给出结果；你点“应用”之前，草稿不会被改动。')
              ),
              h('section', { className: 'dsh-cai-card' },
                h('div', null,
                  h('h3', null, '快捷 Prompt'),
                  h('p', null, '最多 9 条，按列表顺序绑定 Ctrl+1 到 Ctrl+9（网页端可用 Alt+1…9）。点输入框上沿的“快捷 Prompt”可展开窗口；保存后全局生效，所有会话共享这一份设置。')
                ),
                quickCard
              ),
              h('section', { className: 'dsh-cai-card' },
                h('div', null,
                  h('h3', null, 'AI 写作'),
                  h('p', null, '在输入框写好一段话，再点上方按钮：')
                ),
                h('ul', null,
                  h('li', null, '润色：保留原意、事实和专名，改善语病、冗余和表达。'),
                  h('li', null, '续写：从原文结尾自然接着写，不重复原文，也不另起炉灶。'),
                  h('li', null, '生成会流式显示，期间可点“停止”保留已输出文字；停止后可修改，再点“继续写”让 AI 从修改后的稿子接着写。生成不会发送消息，也不会自动写回；点“应用”才写回。若审阅时草稿发生变化，写回会被拦下。')
                )
              )
            );
          };
        }

        // ---------- Composer dock: writing actions + quick prompts ----------
        function createDockComponent(store, connection, api) {
          return function ComposerAiDock(props) {
            var input = typeof props.useInput === 'function' ? props.useInput(function (s) { return s; }) : null;
            var actions = props.inputActions || null;
            var snapshot = useStore(store);
            var quickPair = useState(false);
            var quickOpen = quickPair[0];
            var setQuickOpen = quickPair[1];
            var reviewPair = useState(null);
            var review = reviewPair[0];
            var setReview = reviewPair[1];
            var webSearchPair = useState(true);
            var webSearchOn = webSearchPair[0];
            var setWebSearchOn = webSearchPair[1];
            var noticePair = useState('');
            var notice = noticePair[0];
            var setNotice = noticePair[1];
            var triggerRef = useRef(null);
            var popRef = useRef(null);
            var latestInputRef = useRef(input);
            var latestActionsRef = useRef(actions);
            var abortRef = useRef(null);
            var seqRef = useRef(0);
            var activeJobRef = useRef(null);
            var pollTimerRef = useRef(0);
            var applyLockedRef = useRef(false);
            var noticeTimerRef = useRef(0);
            latestInputRef.current = input;
            latestActionsRef.current = actions;
            var anchor = useComposerAnchor(quickOpen || !!review);

            useEffect(function () {
              store.ensure().catch(function () {});
              return function () {
                window.clearTimeout(noticeTimerRef.current);
                if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
                var active = activeJobRef.current;
                activeJobRef.current = null;
                if (active && active.jobId) { try { rpcCall(connection, 'writing/cancel', { jobId: active.jobId }, new AbortController().signal).catch(function () {}); } catch (_) {} }
                if (abortRef.current) { try { abortRef.current.abort(); } catch (_) {} }
                seqRef.current += 1;
              };
            }, []);

            useEffect(function () {
              if (!quickOpen) return;
              function onOutside(event) {
                var target = event.target;
                if (popRef.current && target && target.nodeType && popRef.current.contains(target)) return;
                if (triggerRef.current && target && triggerRef.current.contains(target)) return;
                setQuickOpen(false);
              }
              document.addEventListener('pointerdown', onOutside, true);
              return function () { document.removeEventListener('pointerdown', onOutside, true); };
            }, [quickOpen]);

            // ESC closes the topmost plugin surface without touching the draft.
            useEffect(function () {
              if (!quickOpen && !review) return;
              function onEscape(event) {
                if (event.key !== 'Escape' || event.defaultPrevented) return;
                if (quickOpen) { event.preventDefault(); setQuickOpen(false); return; }
                if (review) { event.preventDefault(); discardReview(); }
              }
              window.addEventListener('keydown', onEscape, true);
              return function () { window.removeEventListener('keydown', onEscape, true); };
            }, [quickOpen, review]);

            function showNotice(text) {
              setNotice(text);
              window.clearTimeout(noticeTimerRef.current);
              noticeTimerRef.current = window.setTimeout(function () { setNotice(''); }, 2400);
            }

            function injectPrompt(item) {
              var current = latestInputRef.current;
              var currentActions = latestActionsRef.current;
              if (!item || !current || !currentActions || current.phase !== 'plain') return;
              var mode = snapshot.data.insertMode;
              var ok = insertPromptIntoDraft(currentActions, current.draft, item.content, mode);
              if (ok) {
                showNotice('已注入：' + item.title);
                setQuickOpen(false);
                focusComposer();
              }
            }

            // Ctrl+1..9 is captured before browser/menu key bindings. Never fires inside a dialog or our editor.
            useEffect(function () {
              function onKeyDown(event) {
                var digit = shortcutDigit(event);
                if (!digit || event.defaultPrevented) return;
                var target = event.target;
                if (target && target.closest && (target.closest('[data-dsh-cai-root]') || target.closest('[role="dialog"]') || target.closest('[aria-modal="true"]'))) return;
                var seat = document.querySelector('[data-composer-seat]');
                if (!seat) return;
                var active = document.activeElement;
                if (active && active !== document.body && active !== document.documentElement && !seat.contains(active)) {
                  if (active.closest && active.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
                  if (active.closest && active.closest('[role="dialog"], [aria-modal="true"]')) return;
                }
                var state = store.getSnapshot();
                var prompts = state.data && Array.isArray(state.data.prompts) ? state.data.prompts : [];
                var item = prompts[digit - 1];
                if (!item) return;
                var current = latestInputRef.current;
                var currentActions = latestActionsRef.current;
                if (!current || !currentActions || current.phase !== 'plain') return;
                event.preventDefault();
                event.stopPropagation();
                if (insertPromptIntoDraft(currentActions, current.draft, item.content, state.data.insertMode)) {
                  showNotice('已注入 Ctrl+' + digit + ' · ' + item.title);
                  focusComposer();
                }
              }
              window.addEventListener('keydown', onKeyDown, true);
              return function () { window.removeEventListener('keydown', onKeyDown, true); };
            }, [store]);

            function clearPollTimer() {
              if (pollTimerRef.current) { window.clearTimeout(pollTimerRef.current); pollTimerRef.current = 0; }
            }

            function cancelJob(jobId) {
              if (!jobId) return;
              try { rpcCall(connection, 'writing/cancel', { jobId: jobId }, new AbortController().signal).catch(function () {}); } catch (_) {}
            }

            function stopActiveJob() {
              clearPollTimer();
              var active = activeJobRef.current;
              activeJobRef.current = null;
              if (active && active.jobId) cancelJob(active.jobId);
            }

            function discardReview() {
              applyLockedRef.current = false;
              seqRef.current += 1;
              stopActiveJob();
              if (abortRef.current) { try { abortRef.current.abort(); } catch (_) {} }
              abortRef.current = null;
              setReview(null);
            }

            function stopReview() {
              seqRef.current += 1;
              stopActiveJob();
              if (abortRef.current) { try { abortRef.current.abort(); } catch (_) {} }
              abortRef.current = null;
              setReview(function (prev) { return prev ? Object.assign({}, prev, { loading: false, stage: 'stopped', stopped: true, error: '' }) : prev; });
            }

            function startWriting(operation, options) {
              options = options || {};
              applyLockedRef.current = false;
              var current = latestInputRef.current;
              if (!current || current.phase !== 'plain') return;
              var draft = String(current.draft || '');
              var continueFromReview = !!options.continueFromReview;
              var sourceText = continueFromReview ? String(options.sourceText || '') : draft;
              var prefixText = continueFromReview ? sourceText : '';
              if (!sourceText.trim()) return;
              var hostOperation = continueFromReview ? 'continue' : operation;
              var sessionContext = collectSessionContext(sourceText);
              var sessionId = currentSessionId();
              if (sourceText.length > MAX_TEXT_LENGTH) {
                setReview({ open: true, operation: operation, baseText: draft, result: prefixText, loading: false, error: '待处理文本不能超过 ' + MAX_TEXT_LENGTH + ' 个字符，请先删减。', truncated: false, seq: 0, stage: 'error', stopped: false, web: null, usage: null });
                return;
              }
              clearPollTimer();
              if (abortRef.current) { try { abortRef.current.abort(); } catch (_) {} }
              var previous = activeJobRef.current;
              activeJobRef.current = null;
              if (previous && previous.jobId) cancelJob(previous.jobId);
              var seq = ++seqRef.current;
              var controller = new AbortController();
              abortRef.current = controller;
              setQuickOpen(false);
              setReview({ open: true, operation: operation, baseText: draft, result: prefixText, loading: true, error: '', truncated: false, seq: seq, model: null, stage: 'starting', stopped: false, web: null, usage: null });
              rpcCall(connection, 'writing/start', { operation: hostOperation, text: sourceText, context: sessionContext, sessionId: sessionId, webSearch: webSearchOn ? 'auto' : false }, controller.signal).then(function (value) {
                if (seqRef.current !== seq) return;
                abortRef.current = null;
                var jobId = value && value.jobId;
                if (typeof jobId !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(jobId)) {
                  setReview(function (prev) { return prev && prev.seq === seq ? Object.assign({}, prev, { loading: false, error: '生成任务没有启动，请重试。' }) : prev; });
                  return;
                }
                activeJobRef.current = { seq: seq, jobId: jobId };
                function poll() {
                  if (seqRef.current !== seq) return;
                  rpcCall(connection, 'writing/poll', { jobId: jobId }, undefined).then(function (job) {
                    if (seqRef.current !== seq) return;
                    var status = job && job.status || 'error';
                    var running = status === 'running';
                    var text = prefixText + String(job && job.text || '');
                    setReview(function (prev) {
                      if (!prev || prev.seq !== seq) return prev;
                      return Object.assign({}, prev, {
                        loading: running,
                        stage: job && job.stage || prev.stage,
                        result: text || prev.result,
                        web: job && job.web || prev.web,
                        usage: job && job.usage || prev.usage,
                        model: job && job.model || prev.model,
                        truncated: !!(job && job.truncated),
                        stopped: status === 'stopped',
                        error: status === 'error' ? ((job.error && job.error.message) || '生成失败，请重试。') : ''
                      });
                    });
                    if (running) { pollTimerRef.current = window.setTimeout(poll, 90); return; }
                    pollTimerRef.current = 0;
                    if (activeJobRef.current && activeJobRef.current.seq === seq) activeJobRef.current = null;
                  }).catch(function (error) {
                    if (seqRef.current !== seq) return;
                    if (error && (error.name === 'AbortError' || error.code === 'composer-ai/aborted')) return;
                    stopActiveJob();
                    setReview(function (prev) { return prev && prev.seq === seq ? Object.assign({}, prev, { loading: false, error: friendlyError(error) || '获取生成结果失败，请重试。' }) : prev; });
                  });
                }
                poll();
              }).catch(function (error) {
                if (seqRef.current !== seq) return;
                if (error && (error.name === 'AbortError' || error.code === 'composer-ai/aborted')) return;
                abortRef.current = null;
                setReview(function (prev) { return prev && prev.seq === seq ? Object.assign({}, prev, { loading: false, error: friendlyError(error) || '生成失败，请重试。' }) : prev; });
              });
            }

            function applyReview() {
              if (!review || review.loading || applyLockedRef.current) return;
              var current = latestInputRef.current;
              var currentActions = latestActionsRef.current;
              if (!current || !currentActions || current.phase !== 'plain') return;
              if (!String(review.result || '').trim()) return;
              applyLockedRef.current = true;
              // Apply directly to the latest draft: polish replaces it, continue appends to it.
              var next = applyOperationToDraft(review.operation, current.draft, review.result);
              currentActions.setDraft(next);
              if (typeof currentActions.persistDraft === 'function') currentActions.persistDraft();
              seqRef.current += 1;
              stopActiveJob();
              abortRef.current = null;
              setReview(null);
              focusComposer();
            }

            var canWrite = !!(input && actions && input.phase === 'plain' && String(input.draft || '').trim());
            var modeHint = snapshot.data.insertMode === 'replace' ? '替换当前草稿' : '追加到当前草稿';

            return h(React.Fragment, null,
              h('div', { className: 'dsh-cai-dock', 'data-dsh-cai-root': '', 'data-dsh-cai-dock': '' },
                h('div', { className: 'dsh-cai-group' },
                  h('button', {
                    type: 'button', className: 'dsh-cai-chip', 'data-dsh-cai-action': 'polish', disabled: !canWrite,
                    title: canWrite ? '润色当前输入框中的草稿' : '先在输入框写点内容',
                    onClick: function () { startWriting('polish'); }
                  }, h('span', { 'aria-hidden': 'true' }, '✦'), '润色'),
                  h('button', {
                    type: 'button', className: 'dsh-cai-chip', 'data-dsh-cai-action': 'continue', disabled: !canWrite,
                    title: canWrite ? '从当前草稿结尾自然续写' : '先在输入框写点内容',
                    onClick: function () { startWriting('continue'); }
                  }, h('span', { 'aria-hidden': 'true' }, '↪'), '续写')
                ),
                h('button', {
                  type: 'button', className: 'dsh-cai-chip dsh-cai-chip-soft', 'data-dsh-cai-web-toggle': '', 'aria-pressed': webSearchOn ? 'true' : 'false',
                  title: webSearchOn ? '联网核实：自动（默认）。普通续写不查；只有混合字母数字专名才查一次。点击关闭' : '联网核实已关（更快更省）；点击恢复自动',
                  onClick: function () { setWebSearchOn(function (value) { return !value; }); }
                }, '联网核实：' + (webSearchOn ? '自动' : '关')),
                h('button', {
                  type: 'button', className: 'dsh-cai-chip dsh-cai-chip-soft', 'data-dsh-cai-quick-trigger': '', 'aria-expanded': quickOpen ? 'true' : 'false',
                  title: '展开快捷 Prompt 窗口；Ctrl+1…9（网页端可用 Alt+1…9）可直接注入',
                  ref: triggerRef,
                  onClick: function () {
                    if (quickOpen) { setQuickOpen(false); return; }
                    if (review) discardReview();
                    setQuickOpen(true);
                  }
                }, h('span', { 'aria-hidden': 'true' }, '⌘'), '快捷 Prompt', snapshot.data.prompts && snapshot.data.prompts.length ? h('span', { className: 'dsh-cai-foot-hint' }, snapshot.data.prompts.length + ' 条') : null),
                h('span', { className: 'dsh-cai-notice', 'aria-live': 'polite' }, notice || '')
              ),
              h(QuickPromptPopover, {
                open: quickOpen, anchor: anchor, store: store, popRef: popRef,
                onClose: function () { setQuickOpen(false); },
                onInject: injectPrompt
              }),
              review ? h(ReviewPanel, {
                review: review, anchor: anchor,
                onDiscard: discardReview,
                onStop: stopReview,
                onRetry: function () { startWriting(review.operation); },
                onContinueFromReview: function () { startWriting(review.operation, { continueFromReview: true, sourceText: review.result }); },
                onApply: applyReview,
                onResultChange: function (value) { setReview(function (prev) { return prev ? Object.assign({}, prev, { result: value, error: '' }) : prev; }); }
              }) : null
            );
          };
        }

        // ---------- Plugin entry ----------
        function apply(ctx) {
          var connection = ctx && (ctx.connection || (typeof ctx.get === 'function' ? ctx.get('connection') : undefined));
          if (!connection || !connection.rpc || typeof connection.rpc.call !== 'function') {
            try { console.warn('[dsh-composer-ai] connection RPC service unavailable; client UI not mounted'); } catch (_) {}
            return;
          }
          var previous = window[GUARD];
          if (previous && typeof previous.dispose === 'function') { try { previous.dispose(); } catch (_) {} }
          ensureStyle();
          var store = createPluginStore(connection);
          store.ensure().catch(function () {});
          var Dock = createDockComponent(store, connection, null);
          var Settings = createSettingsComponent(store);
          var disposed = false;
          var api = null;
          function onWindowFocus() { if (!disposed) store.ensure(true).catch(function () {}); }
          function dispose() {
            if (disposed) return;
            disposed = true;
            window.removeEventListener('focus', onWindowFocus);
            if (window[GUARD] === api) { try { window[GUARD] = undefined; } catch (_) {} }
          }
          api = { version: VERSION, store: store, __internals: null, dispose: dispose };
          if (ctx.slots && typeof ctx.slots.inject === 'function') {
            ctx.slots.inject('conversation.input.dock', function () {
              return ctx.slots.register({ name: 'conversation.input.dock', id: 'composer-ai-tools', order: 20 }, Dock);
            });
            ctx.slots.inject('settings.section', function () {
              return ctx.slots.register({ name: 'settings.section', id: 'composer-ai', order: 85, label: function () { return 'Composer AI'; } }, Settings);
            });
          }
          window.addEventListener('focus', onWindowFocus);
          if (ctx.logger && typeof ctx.logger.debug === 'function') {
            try { ctx.logger.debug('dsh-composer-ai client ' + VERSION + ' ready'); } catch (_) {}
          }
          if (ctx.effect && typeof ctx.effect === 'function') {
            ctx.effect(function () { return dispose; }, 'dsh-composer-ai: lifecycle');
          }
          window[GUARD] = api;
          return dispose;
        }

        exports.apply = apply;
        exports.inject = ['slots', 'connection'];
        exports.version = VERSION;
        exports.__internals = {
          version: VERSION,
          normalizeLineEndings: normalizeLineEndings,
          normalizeClientSettings: normalizeClientSettings,
          shortcutDigit: shortcutDigit,
          joinContinuation: joinContinuation,
          applyOperationToDraft: applyOperationToDraft,
          mergeSettings: mergeSettings,
          reloadLatestSettings: reloadLatestSettings,
          validateSettingsClient: validateSettingsClient,
          insertPromptIntoDraft: insertPromptIntoDraft,
          panelPosition: panelPosition,
          friendlyError: friendlyError,
          collectSessionContext: collectSessionContext,
          currentSessionId: currentSessionId
        };
        window.__dshComposerAiInternals = exports.__internals;
        return module.exports;
      }
    });
    window.__dshComposerAiBundle__ = true;
  } catch (err) {
    try { console.error('[dsh-composer-ai] bundle load failed', err); } catch (_) {}
  }
})();
