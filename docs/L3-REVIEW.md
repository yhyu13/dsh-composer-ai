# L3 盲审记录 — dsh-composer-ai v0.1.0

## R1（首轮）

- panelId：`composer-ai-v0.1.0`
- 时间：2026-12-22（Asia/Shanghai）
- 模式：`live-llm`，三席均实际运行；模型均为 `deepseek-flash`（同模型多视角，不是异构模型共识，这是本轮限制）
- 结果：`BLOCKED_BY_RISKS`，20 个 blocker，其中 HIGH 8 个、MEDIUM 12 个
- 工具：`l3_trigger_blind_panel`；三席输出架构 / 安全 / 极简各 1 份，上下文无泄漏

### 逐条处置

| ID | 级别 | 处置 | 证据 |
|---|---|---|---|
| BLOCKER-01 | HIGH | 引入 `revision` + `expectedRevision`；服务端按队列串行比较，冲突返回 `composer-ai/conflict`，不写盘；两处 UI 共用同一个 store | 宿主单测“store saves atomically…rejects stale writes”；E2E `concurrent-save-conflict` 与重试 |
| BLOCKER-02 | HIGH | 审阅保存生成时的草稿文本快照；冲突时保留结果与当前草稿，不覆盖；提示并支持“重写”基于最新草稿再生成；应用加单飞锁；文本相等身份是保守策略，已写入 README | E2E `conflict-blocks-writeback`、`conflict-discard-keeps-draft`；客户端 `applyLockedRef` |
| BLOCKER-03 | HIGH | 客户端 `AbortController` → `connection.rpc.call` → RPC request signal → `ctx.llm.stream`；宿主合并 120 秒 `AbortSignal.timeout`；丢弃/卸载/断开走同一取消路径 | 宿主单测覆盖传参、外部 abort、timeout；E2E `discard-closes-and-aborts` |
| BLOCKER-04 | HIGH | 统一字节口径：Prompt 名称 ≤160 B、单条内容 ≤4096 B、总存储 ≤64 KB；草稿 ≤12000 字符且 ≤48 KB；输出 ≤16000 字符且 ≤64 KB；前后端同校验 | 宿主/客户端单测覆盖多字节字符超限；E2E 真实保存读回 |
| BLOCKER-05 | HIGH | 宿主强制校验、120 秒超时、每宿主实例 60 秒最多 12 次生成、输出上限、maxTokens 4096/2048；错误用稳定码 + 本地化文案 | 宿主单测 `rate-limited` / `output-too-long` / timeout；RPC handler 测试 |
| BLOCKER-06 | HIGH | 同目录 `O_EXCL` 临时文件、`mode 0600`、`fsync`、`rename`、再 chmod；目录创建 0700；拒绝符号链接/非普通文件；README 标注 Windows ACL 与明文边界 | 宿主存储单测（非普通路径/大文件）；代码检查；E2E 读回 |
| BLOCKER-07 | HIGH | 同 BLOCKER-03；RPC transport 将请求取消信号传入 handler，handler 传给模型流；宿主不保留跨请求状态 | 代码路径 + 单测 signal 传播/abort/timeout |
| BLOCKER-08 | HIGH | 会话内编辑器与设置页共用客户端 `createPluginStore` 与宿主 revision CAS；两边是同一数据源的两个编辑入口而非各自副本；E2E 验证从会话保存到设置页连续递增 | E2E `in-session-save-host` rev6 → `settings-save-host` rev7 |
| BLOCKER-09 | MEDIUM | 客户端 `apply()` 返回/注册 `dispose`，清理 focus 监听与 GUARD；组件 effect 清理 keydown、pointer、abort、timer；宿主 RPC 注册由 `ctx.effect` 拥有；快捷键焦点限定 | 代码生命周期段；单测 apply effect-owned；E2E 最终状态无 guard 异常/无 page error |
| BLOCKER-10 | MEDIUM | `version` 结构版本 + `revision` 并发版本；保存成功后才更新 UI；失败保持 dirty；损坏文件先备份 `.corrupt-…` 再回退默认 | 宿主单测损坏 quarantine、冲突；E2E 冲突后本地编辑保留 |
| BLOCKER-11 | MEDIUM | 审阅结果只用受控 `<textarea>` 的 `value`，写回只走纯文本 `setDraft`；不使用 innerHTML/Markdown 预览 | E2E `review-html-rendered-as-text`：含 `<img onerror>` 的字面量不执行、无 img 节点 |
| BLOCKER-12 | MEDIUM | `normalizeSettings` 仅按 id/title/content 重建对象和 Prompt 数组，忽略未知键；客户端同样白名单重建 | 宿主单测 `__proto__`/extra 键被忽略 |
| BLOCKER-13 | MEDIUM | 同 BLOCKER-01：revision 冲突显式返回 409 等价错误，客户端保留本地编辑并刷新最新 revision，再由用户决定是否再次保存 | E2E `concurrent-save-conflict`；宿主单测 conflict |
| BLOCKER-14 | MEDIUM | 读取前 `lstat` 校验普通文件 + `size > 64 KB` 拒绝；不读入超大文件；不写空数组覆盖 | 宿主单测 70 KB 文件保持原样并报 `storage-too-large` |
| BLOCKER-15 | MEDIUM | 非 `composer-ai/*` 异常统一返回“操作失败，请稍后重试。”；不记录/回显 Prompt 正文、模型输出、DSH_HOME 绝对路径 | 宿主单测内部异常不回显 `C:/secret/path` |
| BLOCKER-16 | MEDIUM | keydown 只在页面无其它可编辑控件焦点/对话框遮挡时触发；插件自身 root、设置弹窗、侧栏搜索输入框都会跳过；不用全局开关，避免额外设置面 | E2E `shortcut-ignored-in-editor` 与 `shortcut-ignored-outside-composer`（真实侧栏“搜索会话名称”输入框） |
| BLOCKER-17 | MEDIUM | 补齐负向测试：未登录 RPC 401、并发冲突、超时、输出/输入上限、大文件、非普通路径、原型污染、HTML 纯文本、焦点隔离、abort、rate limit | Node 17/17；E2E 31/31；`verify.mjs` 强制关键用例存在 |
| BLOCKER-18 | MEDIUM | 64 KB 总上限在 4 字节 UTF-8 字符下可达，并非不可达；保留自定义宿主 JSON 存储是因为 Prompt 列表是运行时数据，不是静态插件配置 schema，需要 revision、损坏隔离与原子写；不引入额外依赖 | README 存储章节；字节上限单测；`verify.mjs` markers |
| BLOCKER-19 | MEDIUM | 明确零第三方运行时依赖；package.json 无 `dependencies`，只注入 DSH 服务与 Node 内置模块；测试期依赖为系统 Python + Playwright | README 运行时依赖；`verify.mjs` zeroRuntimeDeps |
| BLOCKER-20 | MEDIUM | 驳回“移除 portal”建议：DSH `conversation.input.dock` 官方契约明确要求 fixed 浮层 portal 到 body，否则会被 composer 容器裁切/层叠；保留 portal 是遵守宿主契约 | DSH 当前版 `slots.ts` 注释（fixed overlays must portal to the document body）；证据截图 |

### 说明

- 本轮三席来自同一个模型（`deepseek-flash`）的独立上下文，不是三个不同模型；异构模型多样性未达标，按事实披露。
- 首轮意见里部分“未声明/未定义”的判断来自提案摘要而非最终代码；本记录以最终代码 + 实测证据为准，不把摘要缺漏当作产品缺陷，但据此补齐了 README 和负向测试。
- 首轮修复阶段证据：`npm test` 17/17，隔离真实 DSH E2E 31/31，`verify.mjs` 8/8，`verify.mjs --negative` 按预期失败。后续复测见下一节。

## R2–R7 复测与最终状态

说明：以下每轮都是新拉的 `l3_trigger_blind_panel` 独立盲审，不是同一批评审对原 blocker 的逐条投票；越到后几轮，不同席位对“安全加固是否过度”出现直接冲突。全部工具调用和处置如下，**最终没有拿到工具返回的 PASS**，不把“已修很多”写成“盲审通过”。

| 轮次 | 工具结果 | 新增实质发现 | 处置 |
|---|---|---|---|
| R2 | `BLOCKED_BY_RISKS`，2 HIGH | Windows 上没有真实仅当前用户 ACL；冲突只重载整表再保存会覆盖另一处不同字段修改 | 加 Windows `icacls` 限权；客户端实现三向合并，设置页与会话编辑共享同一 store |
| R3 | `BLOCKED_BY_RISKS` | 备份应先限权再写明文；系统工具用绝对路径并回读校验；delete-vs-edit / 同 ID 新增应算冲突；compact 编辑器缺少“载入最新”；失败分支未覆盖 | 备份顺序修正；绝对路径 + ACL 回读；补齐冲突单测；compact 编辑器加“载入最新”；E2E 加阻止保存→载入最新→重保存闭环 |
| R4 | `BLOCKED_BY_RISKS`，1 HIGH | ACL 回读未证明 trustee 是当前用户 | 先做账户/SID 匹配，后在 R6 进一步改为 SID 型 SDDL 唯一判定 |
| R5 | `BLOCKED_BY_RISKS`，1 HIGH + 1 MEDIUM | “载入最新”若刷新失败是否仍解禁保存；SID 正则排斥 Entra 风格 | `resetDraft` 改为先成功 `ensure(true)` 才更新 base、清 blocking、解禁保存；SID 改为通用格式并保底拒绝内置/组 SID（R6 完成） |
| R6 | `BLOCKED_BY_RISKS`，3 HIGH + 4 MEDIUM | whoami SID 可能自指且接受内置/组 SID；改名后验失败会留下明文；文本/名称匹配本地化脆弱；RPC/限流/IDOR；备份/保留 ID；合并净收益证据 | 拒绝内置/组 SID；ACL 回读改用 `icacls /save` 的 UTF-16 SDDL，以 SID 唯一判定（恰好 1 个 Allow、非继承、FA、SID 与 whoami 完全一致）；改名后失败删除本次文件；并发生成上限 3；拒绝保留 Prompt ID；空原型 map；备份只留 5 份；补证据 |
| R7 | `BLOCKED_BY_RISKS`（6 项意见；安全席 30s 超时降级 heuristic，仅 2 席 live） | 多宿主进程共享同 DSH_HOME 的 rev/限额未跨进程协调；极简席认为 SDDL 回读与双限流过度；final 校验失败不恢复旧文件；active 槽位释放与超时机制 | 未再改动代码，原因见下 |

### R7 残余与接受理由

1. **多宿主进程并发**：当前 rev CAS、限流、并发计数、备份清理都按单个宿主进程设计。DeepSeek Harness 桌面端正常只有一个宿主进程；如果用户手动同时运行多个宿主并指向同一 `DSH_HOME`，最后写入者可能覆盖另一进程的修改。v0.1.0 明确只支持单宿主进程；不宣称多进程一致性。
2. **SDDL 回读/双限流的复杂度**：极简席要求删除，但 R2/R4/R6 安全意见坚持 Windows owner-only  ACL 与并发保护。我们选择保留 fail-closed 的安全实现（SDDL 用 SID 唯一判定，不依赖本地化名称），并接受极简席指出的“多代码、多失败模式”代价；单用户且用标准本地账户/目录时可正常工作。
3. **final 校验失败回滚**：rename 后最终校验失败会删除本次文件并报 `composer-ai/storage-acl`；旧文件不会自动恢复（不把 `.corrupt-*` 当回滚源）。这是极端失败路径，行为已写入 README。若要更强，需要下一版引入“上一版有效快照 + 原子回滚”。
4. **active 槽位与取消**：生成已有 `AbortSignal.timeout(120s)` 与外部请求信号的合并信号，且 `finally` 归还 active 计数；连接取消依赖传输层取消信号（RPC 未提供服务端 jobId/缓存结果，因此没有跨会话 IDOR 面）。R6 指出的“没有超时”与最终代码不符，R7 已将其视为已覆盖。
5. **L3 门禁结论**：盲审工具在 R1–R7 均返回 `BLOCKED_BY_RISKS`，没有 PASS。记录此事实；本交付依据 23 项单测、35 项真实 DSH E2E、verify 正常/负数与逐轮修复证据，不声称通过盲审。
6. **席位降级**：R5 安全席、R6/R7 架构或安全席出现 30 秒超时并回退 heuristic；多数轮不是三个实时异构模型共识。全部模型为 `deepseek-flash`。
7. **合并净收益**：E2E `concurrent-save-merge` / `in-session-save-host`：本地改 Prompt 1、外部改 Prompt 2，保存后 revision 6 同时保留两者；单测覆盖同 Prompt 删除对修改/同 ID 新增异内容冲突；E2E `merge-conflict-blocks-save` → `merge-load-latest-clears-block` → `merge-manual-retry-saves` 覆盖真实冲突的阻断、载入和重放。不是“无证据加复杂度”。
8. **默认目录边界**：默认存储文件在用户自己的 `DSH_HOME` 顶层；插件不递归修改宿主目录 ACL（避免破坏宿主），只对文件与 `.corrupt-*` 备份做当前用户 SID 的 FullControl。拥有该目录写权限的其他主体仍可删除/替换文件（无法读内容）；需要独立目录隔离时用 `DSH_COMPOSER_AI_STORE` 指向调用方自管目录。

### v0.1.0 最终证据快照（历史）

- `npm run check`：通过
- `npm test`：23/23 通过
- 隔离真实 DSH 0.3.0-rc.4 E2E：35/35 通过（`evidence/e2e/dsh-e2e.json`）
- `node scripts/verify.mjs`：8/8 通过，exit 0
- `node scripts/verify.mjs --negative`：预期 exit 1
- 截图：`evidence/e2e/screenshots/01-dock.png` … `07-conflict-guard.png`

## v0.1.1 实测修订（2026-12-22，用户反馈后）

本节晚于 R1–R7；上面的盲审记录是 v0.1.0 历史，不是 v0.1.1 的新盲审。

- 用户实测：续写“你好deepseek”回成写作助手自我介绍；审阅中改草稿后被拦截；快捷 Prompt 与润色/续写被分到左右两端。
- 按 prompt-pro 五槽 brief（`specs/006-composer-ai-fixes/prompt-pro-brief.md`）执行：续写改为纯正文续写并加宿主侧窄守卫、一次重试/二次拦截；润色采用专业编辑 + 批判性审校提示；应用移除草稿变化比较，作用于最新草稿（润色替换、续写追加）；dock 移除 flex spacer，控件相邻左对齐。
- 证据：`npm test` 25/25；隔离真实 DSH E2E 36/36；`verify` 正常 8/8 exit 0、negative exit 1。新断言：`dock-controls-grouped`（gap 6px、无 spacer）、`continue-does-not-reply-as-assistant`、`draft-change-applies-anyway`。
- 本轮未再跑无尽 L3 盲审；用户明确要求用 prompt-pro 与批判性思考，本修订以可判定测试与真实 E2E 为准。

- 重启后真实桌面 host 页面复验（2026-12-22，`evidence/live-desktop.json`）：hostPid 60476、bootId `77afc3e9-1d27-4528-a348-f33110150a02`、request completed、本会话 registry resumed；真实 host 在线页面读到 `internals.version=0.1.1`、`guard=true`、dock=1、spacer=0、gap=6px。
- 该轮 CUA 桌面窗口截图连续返回 `WINDOW_CHANGED`，无障碍树仅暴露标题栏；因此用同一 desktop host 的带 token 在线页面验真实加载状态（token 不落盘）。
- 尝试在助手回合仍运行时再从同 host 发起“你好deepseek→续写”交互探针，模型流等待导致探针被取消；只读复查 live 页面 composer 为空、review 为空。该交互不计通过；隔离 E2E 36/36 已覆盖。

## v0.1.2 宽度修订（2026-12-23，用户截图反馈）
- 用户截图：工具栏占满整行，和居中输入框不同宽。隔离真实 DSH 在 3440×1402 实测：dock 宽 3153px（280→3433），composer 卡片 `.GRgSLq_card` 宽 912px 居中；同时从 DSH 安装包确认变量 `--dsh-composer-card-max-width`（= chat content + 32px）与 `--dsh-composer-dock-inset`（8px）。
- 修正：`.dsh-cai-dock` 增加 `max-width: var(--dsh-composer-card-max-width, 912px); margin: 0 auto;`（`box-sizing: border-box` 已有），不在代码里写死 912，随 DSH 宽度变量响应。
- 回归：单测 25/25；隔离真实 DSH E2E 38/38（新增 `dock-matches-composer-card`：1440 宽 dock=card=774.4px，left/right 一致；`dock-matches-composer-wide`：2560 宽 dock=card=912px，居中，left=960.5/right=1872.5 一致，旧版此处 dock 会铺满）；verify 正常 8/8 exit 0、negative exit 1。
- 重启后真实桌面 host 复验（2026-12-23，`evidence/live-desktop-v0.1.2.json`）：hostPid 17612、request completed、本会话 resumed；真实 host 在线页面读到 `version=0.1.2`、`guard=true`、dock=1、dock/card 均 912px、left/right 均 1400.5/2312.5、`matchesCard=true`、gap 6px、spacer=0（3440×1402 独立浏览器对同一 host 页面量测；token 不落盘）。

## v0.2.0 默认联网 + 会话上下文（2026-12-23，用户反馈“2dhd 是一种游戏美术风格”）
- 根因：润色/续写原实现只调用 `ctx.llm.stream`，没有检索也没有会话上下文；模型遇到 2DHD 就编成“记号/圈内简写”。实际 HD-2D 是 2D 像素角色 + 3D 场景/光影（Square Enix《歧路旅人》带火）；原词 `2dhd` 搜索会命中 PDB 蛋白结构，拼写重排 `hd2d` + “游戏美术”才回到正确领域。
- 实现：客户端 `collectSessionContext` 取当前页 `[data-chat-flow-kind]` 最近最多 6 条可见消息（每条 ≤1200 字、总 ≤5000 字），并从 `[data-conversation-session]` 取 sessionId；宿主 `webSearchQueries` 用上下文同术语子句 + 混合字母数字拼写重排（2dhd→hd2d 等，最多 4 查询），`searchWebGrounding` 调 `ctx.web.search`（每查询 maxResults 3，总来源 ≤8，20 秒超时），并包在 `ctx.agents.withInitiator(ctx.agents.get(sessionId), …)` 里以使用当前账号登录；提示词把上下文与外部不可信摘要分开标注，默认 `webSearch` 开；审阅框显示来源数量与展开链接，搜索不可用/失败/无结果时降级为“未核实”但不阻塞生成。
- 关键排错：不把 `web` 放进 `inject` 时 `ctx.get('web')` 为空；不绑定 initiator 时 DeepSeek search provider 报 `WEB_PROVIDER_CREDENTIAL_MISSING`（账号登录不被采用）。补 `inject: ['connection','llm','webServer','web','agents']` 与 initiator 绑定后，隔离真实 DSH E2E 的 `web.ok=true`。
- 回归：单测 29/29；隔离真实 DSH E2E 41/41（新检查 `session-context-captured`、`session-context-seeded`、`continue-web-grounded-2dhd`）；`continue-web-grounded-2dhd` 文本开头为“把复古像素美术与现代高清渲染结合起来的游戏美术风格，通常也被写作 HD-2D…”，来源显示“联网核实：4 组查询 · 8 条来源”，8 个链接可点；verify 正常 8/8 exit 0、negative exit 1；版本 0.2.0。
- 思考强度：不额外开启 high；继承部署默认，隔离 E2E 模型映射为 `deepseek-account / deepseek-flash / low`。
- 隐私边界：默认将最近最多 6 条可见会话消息与 sessionId 发给模型/搜索 provider；只读当前页 DOM，不读取隐藏 system prompt、工具内部或其它会话；搜索失败不阻塞，但会提示“联网核实未完成”。详细见 README。
- 重启后真实桌面 host 复验（2026-12-23，`evidence/live-desktop-v0.2.0.json`）：hostPid 69784、bootId `bd1d144b-3fb9-41b6-9f9f-4f625fba2ce4`、request completed、本会话 resumed；真实 host 在线页面读到 `version=0.2.0`、`guard=true`、dock=1、dock/card 均 912px、left/right 均 1400.5/2312.5、`matchesCard=true`、gap 6px、spacer=0（3440×1402 独立浏览器对同一 host 页面量测；token 不落盘）。该次桌面复验只核对版本/宽度；联网+上下文的真实交互由隔离真实 DSH E2E 41/41 验证；助手回合内未再从同 host 发起续写（避免模型流自锁）。

## v0.3.0 流式 / 停止 / 改稿续写 / token（2026-12-23，用户截图与追问）
- 架构：DSH `connection.rpc.handle` 只支持 unary，不能服务端推送；采用宿主内存 job：`writing/start` 立即回 jobId，`writing/poll` 约 90ms 拉 text/stage/web/usage/status，`writing/cancel` abort 并保留 partial；旧 unary `writing/generate` 保留兼容。生成预算（同时 ≤3、每 60 秒 ≤12）沿用；job TTL 10 分钟、最多 64 条已完成任务；宿主重启后旧 jobId 失效。
- 流式：`collectGeneration` 每个 text-delta 回调 `cleanStreamingOutput`（去开头 fence），job 持有 partial；客户端 loading 时 textarea 只读并显示已输出，底部出现“停止”。“停止”后 seq 屏障使晚到 poll 不覆盖，文字可编辑；`继续写` 把当前编辑后的结果作为新 `continue` 生成源，前缀（人工修改）保留，后面接新内容；`重写` 仍从原草稿开始。`应用` 仍作用于最新草稿。
- token：读取 `ctx.llm.stream` 的 `usage` chunk（`inputTokens` 未缓存、`cacheReadTokens`/`cacheWriteTokens`、`outputTokens`、`reasoningTokens`、`totalTokens`），自动重试时 addUsage 累加；审阅框显示“模型用量：输入 …（缓存 …）· 输出 … · 总计 … tokens”。只统计写作模型调用，不含联网搜索内部辅助调用。
- 回归：单测 31/31；隔离真实 DSH E2E 46/46（新增 `continue-usage-reported`、`continue-stream-visible-before-done`、`continue-stop-keeps-partial`、`continue-after-edit-continues`、`continue-after-edit-usage-reported`）。真实证据：续写 loading=true 时已显示 13 字（stopButton=true）；停止后保留 13 字、stopped=true、readOnly=false；人工改为 25 字后“继续写”完成 143 字且保留“【人工补充：灯塔亮了。】”；两次续写用量输出分别 155 / 179 tokens，总计 1.6K；“2dhd是一种”仍续为 HD-2D 游戏美术风格并显示 4 组查询/8 条来源。verify 正常 8/8 exit 0、negative exit 1；版本 0.3.0。
- 局限：真正开始生成要等联网核实完成（web 搜索期间只显示“正在联网核实…”）；token 只覆盖写作模型，不含联网检索内部辅助调用；job 状态仅在内存，宿主重启后不能续；客户端以约 90ms 轮询模拟推送，不是 WebSocket 服务端推送。
- 重启后真实桌面 host 复验（2026-12-23，`evidence/live-desktop-v0.3.0.json`）：hostPid 60264、bootId `6bb7baae-ba54-442d-9081-cf01c6a04033`、request completed、本会话 resumed；真实 host 在线页面读到 `version=0.3.0`、`guard=true`、dock=1、dock/card 均 912px、left/right 均 1400.5/2312.5、`matchesCard=true`、gap 6px、spacer=0（3440×1402 独立浏览器对同一 host 页面量测；token 不落盘）。该次桌面复验只核对版本/宽度；流式/停止/改稿继续写/token 的真实交互由隔离真实 DSH E2E 46/46 验证。

## v0.4.0 按需核实 / 不再说教（2026-12-23，用户截图“2dHD 各有所指”反馈 + “查续写 agent、多快好省”）
- 调研：Zed edit prediction 的 p50<200ms/p90<500ms 指标 + speculative decoding；Cursor Tab 的专用编辑预测模型与长上下文；Continue autocomplete 的 FIM prefix/suffix 与受限上下文；GitHub Copilot inline suggestions 的光标附近代码/打开的 tab。结论：热路径用上下文与专用续写请求，不每次联网；插件不引入额外模型/FIM/投机解码。
- 根因排查：v0.2.0 留下的“没领域就视为歧义/不要下定义”系统提示和 `formatWebGrounding` 末句仍在；v0.4 早期还发现 `options.web` 即使 disabled 也会注入“本次联网核实未完成：对没有把握的专有名词不要下定义…”。此外查询先剥掉“是一种”等自然句线索，再混入蛋白+游戏美术来源。
- 修正：删除所有“视为歧义/不要下定义/谨慎承接”提示；disabled 的 web 当不存在，不注入 system/user 文本；`webSearchQueries` 保留自然句（如 2dHD是一种），只旋转专名（hd2d是一种）；新增 `selectRelevantWebSources` 按草稿/上下文词面相关性与中文字符匹配只选一组来源（最多 3 条），并过滤与术语词形重叠的英文碎片（修复 dhd 命中 2DHD 的 bug）。默认从每次联网改为 `auto`：只有 `needsWebLookup(draft)`（3–10 位混合字母数字专名）才查；普通续写不查；工具栏“联网核实：自动/关”可切换。
- 验证：单测 35/35；真实 DSH E2E 50/50（新增 `web-auto-default-on`、`continue-plain-prose-skips-web`、`continue-no-context-writes-not-lectures`、`continue-context-only-2dhd` 等）。证据：无上下文且 `ctxHas2dhd=false` 的 `2dHD是一种` 自动查 4 组查询/3 条来源，续写为“2D像素角色+实时3D场景+《八方旅人》”游戏美术，无说教词；普通雨夜续写 `web=null`；上下文+关联网也写成游戏美术且 `web=null`；自动模式+上下文有 4 组查询/3 条来源。
- 局限：`auto` 仅凭“混合字母数字专名”触发，带其它类型的歧义术语可能不触发；词面相关性选组是启发式，仍可能选错领域（有单测覆盖 2dhd 游戏 vs PDB 蛋白，不是所有领域）；没有 FIM/专用小模型/投机解码，速度仍受部署模型与首 token 延迟限制；context 仍最多 6 条/5000 字。
- 重启后真实桌面 host 复验（2026-12-23，`evidence/live-desktop-v0.4.0.json`）：hostPid 105892、bootId `40467e6f-4375-4dec-80ec-894e18e66daa`、request completed、本会话 resumed；真实 host 在线页面读到 `version=0.4.0`、`guard=true`、dock=1、dock/card 均 912px、left/right 均 1400.5/2312.5、`matchesCard=true`、spacer=0（3440×1402 独立浏览器对同一 host 页面量测；token 不落盘）。该次桌面复验只核对版本/宽度；按需核实/无说教/上下文路径由隔离真实 DSH E2E 50/50 验证。桌面探针的旧 `gap` 字段（118）未计新增“联网核实”按钮；E2E 实测续写→联网核实、联网核实→快捷 Prompt 两段 gap 各 6px。
## v0.5.0 上下文去污染 + 草稿语境免查（2026-12-23，“还是不行”反馈）
- 现象：v0.4.0 后仍出现 2hHD/GTA 大段“缩写不唯一/金融代号/读者/写作者最好…”说教。
- 根因 A（上下文污染）：collectSessionContext 取最近 6 条整段（含助手分析与用户吐槽），模型学舌。现在只取用户短句（6–240 字）、含同术语、非元话语（sentenceIsMeta 过滤“缩写/不唯一/歧义/读者/写作者/金融/代号/误解/具体含义”等），最多 2 句、总 ≤700 字，不取助手分析。
- 根因 B（错词强制搜索）：2hHD 草稿已有像素/光影领域，auto 仍去搜 → 只命中 PDB 2HHD 蛋白，反被引偏。needsWebLookup 现在要求草稿去掉术语、“是一种”等 cue 与标点后的剩余内容 <8 字（空壳）才查；带语境的 2hHD 不查，空壳 2dHD 仍查。
- 验证：单测 35/35、E2E 53/53、verify 8/8 exit 0、negative exit 1。新 E2E：聊天里塞入吐槽后 collectSessionContext('GTA 是一种') 为 0 字；GTA 续写成“开放世界/犯罪题材…Grand Theft Auto”游戏且 web=null、无金融/缩写词；带像素/光影语境的 2hHD 续写 web=null，续写“低分辨率骨架…景深…粒子…”，无“缩写/金融/代号”。
- 局限：sentenceIsMeta 为词面过滤（可能漏极短元话语或误伤含“缩写/代号”等词的合法领域句）；裸 GTA 不联网依赖模型常识；不改部署模型/推理强度。
- 重启后真实桌面 host 复验（2026-12-23，`evidence/live-desktop-v0.5.0.json`）：hostPid 132256、bootId `d627e7e7-1f94-42a9-955f-62cfe1811383`、request completed、本会话 resumed；真实 host 在线页面读到 `version=0.5.0`、`guard=true`、dock=1、dock/card 均 912px、left/right 均 1400.5/2312.5、`matchesCard=true`、spacer=0。该次桌面只复核版本/宽度；上下文去污染/GTA/2hHD 由隔离真实 DSH E2E 53/53 验证（含 `meta-chat-not-fed-to-continuation-context`、`continue-gta-writes-not-lectures`、`continue-2hhd-with-context-skips-web-and-writes`）。探针旧 gap=118 未计新增联网核实按钮，E2E 两段 gap 各 6px。



