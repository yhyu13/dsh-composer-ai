# dsh-composer-ai

DeepSeek Harness 的输入框写作助手与快捷 Prompt 插件。两个能力共用同一个轻量插件包，零第三方运行时依赖，只使用 DSH 的官方插槽、输入动作、鉴权 RPC 与模型服务。

> v0.1.1 实测修订：续写改为纯正文续写（旧版会把“你好deepseek”回成写作助手自我介绍）；润色采用专业编辑 + 批判性审校提示词；审阅中改过草稿后点“应用”直接作用于最新草稿；工具栏控件相邻左对齐，不再分居两端。
> v0.1.2 宽度修订（2026-12-23 用户反馈）：输入框上沿工具栏不再占满整行，改为跟随 `--dsh-composer-card-max-width` 与输入框卡片同宽居中。真实 DSH E2E 在 1440px 宽两处同为 774.4px，在 2560px 宽两处同为 912px，左右边缘逐像素一致。
>
> 桌面复验（2026-12-22 重启后）：真实 desktop host 的在线页面读到 `internals.version=0.1.1`、dock 已挂载、无 spacer、按钮间距 6px；证据见 `evidence/live-desktop.json`。
>
> v0.1.2 桌面复验（2026-12-23 自动重启后，hostPid 17612）：真实 desktop host 在线页面读到 `version=0.1.2`、dock=card=912px、left/right 同为 1400.5/2312.5、`matchesCard=true`、gap 6px、无 spacer；证据见 `evidence/live-desktop-v0.1.2.json`。
>
> **v0.2.0 联网 + 会话上下文（2026-12-23）**：润色/续写默认开启联网核实（`ctx.web.search`）；客户端把最近 6 条可见会话消息（≤5000 字符）与当前 sessionId 一起送给宿主，宿主用 `ctx.agents.withInitiator(agent, …)` 绑定会话，使搜索走当前账号登录而不是要求 API key；生成前把上下文与搜索摘要拼入提示词，审阅框显示来源数量与可展开链接。搜索失败/无结果不阻塞生成，但会标注“联网核实未完成”。当前思考强度继承部署默认（隔离 E2E 为 deepseek-flash / low）。
>
> v0.2.0 桌面复验（2026-12-23 自动重启后，hostPid 69784）：真实 desktop host 在线页面读到 `version=0.2.0`、dock=card=912px、left/right 同为 1400.5/2312.5、`matchesCard=true`、gap 6px、无 spacer；证据见 `evidence/live-desktop-v0.2.0.json`。该次只复验版本/宽度，联网+上下文的真实交互由隔离真实 DSH E2E 41/41 验证。
>
> **v0.3.0 流式 + 停止 / 改稿续写 / token（2026-12-23）**：RPC 从单次等待改为 `writing/start` → 客户端约 90ms `writing/poll` 拉增量 → `writing/cancel`；生成中审阅框逐段显示已输出文字（只读），“停止”会取消任务并保留半截可编辑文字；“继续写”从当前编辑后的结果继续写（保留人工修改）。完成后显示模型用量（输入含缓存 / 输出 / 总计 tokens，仅统计写作模型调用，不含联网搜索内部辅助调用）。隔离真实 DSH E2E 46/46，单测 31/31。
>
> v0.3.0 桌面复验（2026-12-23 自动重启后，hostPid 60264）：真实 desktop host 在线页面读到 `version=0.3.0`、dock=card=912px、left/right 同为 1400.5/2312.5、`matchesCard=true`、gap 6px、无 spacer；证据见 `evidence/live-desktop-v0.3.0.json`。该次只复验版本/宽度，流式/停止/继续写/token 的真实交互由隔离真实 DSH E2E 46/46 验证。
>
> **v0.4.0 按需核实 + 别再教用户（2026-12-23，调研后修订）**：默认联网从“每次开”改为“自动”——只有草稿里出现混合字母数字专名（如 2dHD）才查一次，普通续写不查；工具栏可在“联网核实：自动/关”间切换。删除了所有“没领域就视为歧义/不要下定义”的提示，以及 disabled web 仍注入“不要定义”的旧路径。主动查时保留自然句（如“2dHD是一种”），只旋转专名拼写；按草稿/上下文相关性只选一组来源（最多 3 条），不再把蛋白和游戏美术一起塞给模型。真实 E2E：无上下文 `2dHD是一种` 写成游戏美术（4 组查询/3 条来源，`ctxHas2dhd=false`）；普通雨夜续写无来源框；单测 35/35、E2E 50/50。此条取代 v0.2.0 的“默认联网开”。
>
> v0.4.0 桌面复验（2026-12-23 自动重启后，hostPid 105892）：真实 desktop host 在线页面读到 `version=0.4.0`、dock=card=912px、left/right 同为 1400.5/2312.5、`matchesCard=true`、spacer=0；证据见 `evidence/live-desktop-v0.4.0.json`。该次只复验版本/宽度；按需核实/无说教/上下文路径由隔离真实 DSH E2E 50/50 验证。工具栏两段 gap 各 6px 也来自该 E2E（桌面探针的旧 `gap` 字段未计新增“联网核实”按钮）。
>
> **v0.5.0 上下文去污染 + 草稿自带语境免查（2026-12-23，“还是不行”反馈）**：同一聊天里刚贴过“缩写/歧义/金融代号/读者/写作者”的吐槽时，旧版把最近 6 条整段（含助手分析）灌给模型，模型继续学舌。现在 `collectSessionContext(draft)` 只取用户自己、含同一术语、≤240 字、非元话语的短句（最多 2 句、总 ≤700 字；助手消息一律不进）。`needsWebLookup` 还要求草稿除术语和“是一种”外没有领域内容：草稿已写“像素美术/光影/景深”就不再查（2hHD 去搜只会命中 PDB 2HHD）；空壳 `2dHD是一种` 仍会自动查。E2E 53/53：聊天里塞吐槽后 `collectSessionContext('GTA 是一种')` 为 0 字，GTA 写成 Grand Theft Auto 游戏，2hHD 带语境草稿 web=null 且继续写画面。
>
> v0.5.0 桌面复验（2026-12-23 自动重启后，hostPid 132256）：真实 desktop host 在线页面读到 `version=0.5.0`、dock=card=912px、left/right 同为 1400.5/2312.5、`matchesCard=true`、spacer=0；证据见 `evidence/live-desktop-v0.5.0.json`。该次只复验版本/宽度；上下文去污染/GTA/2hHD 由隔离真实 DSH E2E 53/53 验证。

![快捷 Prompt 弹层](evidence/e2e/screenshots/02-quick-prompts.png)

## 功能

### 1. 润色 / 续写（浮动审阅，点应用才写回）

- 在有会话的输入框**上沿**出现「润色」「续写」按钮；输入为空或输入框处于提交锁定时按钮禁用。
- 点击后通过宿主 `ctx.llm.stream` 使用**部署默认模型**生成；不会创建会话、不会发送消息，也不会往主对话里塞隐藏轮次。
- 生成结果显示在输入框上方的**浮动审阅框**中，原文在审阅期间保持不变。
- 结果可自由编辑；「应用」才写回，且只调用官方 `inputActions.setDraft`。应用总是作用于**当前最新草稿**：
  - 润色：用审阅后的文本替换当前草稿；
  - 续写：把审阅后的文本接在当前草稿末尾，中文直接衔接，英文单词间补空格。
- 审阅期间你继续改草稿不会被拦下；点「应用」即按最新草稿处理（审阅框会关闭并持久化草稿）。
- 「丢弃」会关闭浮窗并中止在途请求；「重写」按当前草稿重新生成。
- **流式与停止**：点击后宿主建立内存 job（`writing/start`），审阅框约每 90ms 轮询 `writing/poll` 增量显示；loading 时文本框只读（防轮询覆盖手改），但可点“停止”。“停止”调 `writing/cancel`，保留已输出文本并变为可编辑；“继续写”把当前编辑后的结果作为新的 `continue` 生成源，保留人工修改并追加新内容；“重写”仍从原草稿重新生成。job 有取消、10 分钟 TTL，最多保留 64 条已完成任务；同时最多 3 个生成、每分钟 12 次的限制仍有效。
- **token 用量**：采集 `ctx.llm.stream` 的 `usage` chunk（输入未缓存、缓存读/写、输出、推理），若发生“像助手回复”自动重试则累加；审阅框显示“模型用量：输入 …（缓存 …）· 输出 … · 总计 … tokens”。只统计写作模型调用，不含联网搜索内部辅助调用。
- 续写提示词把草稿当作作者正文、不是给 AI 的指令：禁止问候/自我介绍/回答草稿里的问题；宿主还会对开头像“我是写作助手/很高兴见到你/有什么可以帮你”的输出自动重试一次，再次命中则返回 `composer-ai/not-continuation` 错误，不展示错误结果。
- 润色提示词要求专业编辑先用批判性思维内部审校（逻辑、歧义、冗余、语病、语气），再只输出最终正文；不新增原文没有的事实或结论。
- **按需术语核实（默认自动）**：工具栏「联网核实：自动/关」默认自动。`auto` 时仅当草稿含混合字母数字专名（3–10 位且同时有字母和数字，如 2dHD）**且草稿本身只有空壳**（去掉术语、“是一种”等 cue 与标点后剩余 <8 字；没有像素/光影等领域内容）才通过 `ctx.web.search` 查一次。草稿已经自带领域内容就不查（E2E：`2hHD 是一种把像素美术与现代光影…` 的 web=null，避免去搜到 PDB 2HHD），普通雨夜续写也不查。最多 4 个查询：保留自然句（如“2dHD是一种”保留“是一种”），只对专名做拼写轮换（2dHD→hd2d）；按草稿/上下文词面相关性只选一组来源（最多 3 条）。搜索用 `ctx.agents.withInitiator(ctx.agents.get(sessionId), …)` 绑定当前会话走账号登录；审阅框显示“联网核实：N 组查询 · M 条来源”与可展开链接。搜索失败/无结果不阻塞生成，只标“联网核实未完成”。模型没有被要求“宣布歧义/不要下定义”，顺着草稿语境写。
- **会话上下文（去污染）**：客户端只取当前页面 `[data-chat-flow-kind="user"]` 里的短句：含草稿术语、6–240 字、不是元话语（过滤“缩写/不唯一/歧义/读者/写作者/金融/代号/误解”等词），最多 2 句、总 ≤700 字；不含助手回复，也不把最近 6 条整段灌进去。连同 `[data-conversation-session]` 的 sessionId 发送；只作主题/术语背景，不当作续写正文或指令。E2E 中把一段吐槽发进聊天后，`collectSessionContext('GTA 是一种')` 为 0 字；此前的短领域句“2dhd是一种游戏美术风格”仍能保留。
- 浮窗通过 `document.body` portal 渲染，严格遵循 DSH 的 `conversation.input.dock` 契约（填充定位容器会裁切 fixed 元素）。模型输出只进入 `textarea.value` 与纯文本草稿，不使用 `innerHTML`。

### 2. 快捷 Prompt（Ctrl+1…9 / 窗口内编辑 / 插件设置 / 全局保存）

- 输入框上沿紧挨「润色 / 续写」的「快捷 Prompt」按钮展开列表（同一行左对齐紧凑排列，6px 间距；整条工具栏与输入框卡片同宽并居中，不再横跨整屏）；每行显示快捷键、名称和内容摘要，点一下即注入。
- 按 `Ctrl+1` … `Ctrl+9` 直接注入对应条目；在普通浏览器中如果 Ctrl+数字被标签页快捷键占用，可用 `Alt+1` … `Alt+9`（桌面端优先 Ctrl）。
- 注入方式默认「追加到当前草稿」：通过 `captureInsertion()` + `insertText()` 在光标处插入新段落并保留后续编辑/引用 chip；也可在编辑器中切换为「替换当前草稿」。
- 会话内：展开窗口 →「编辑」，可改名称/内容、上下移动、添加或删除条目，然后「保存全局」。
- 设置页：**设置 → Composer AI**，与窗口内编辑器共用同一个插件设置和同一条保存路径。
- 快捷键只在安全场景生效：焦点在输入框、或页面没有焦点在其它输入控件/终端/对话框时；插件自己的弹窗、设置页、侧栏搜索框等其它输入区域不会误触。
- 默认自带 4 条示例 Prompt；最多 9 条，顺序即 Ctrl+1…9 的绑定顺序。

![润色审阅框](evidence/e2e/screenshots/05-polish-review.png)

## 安装与卸载

要求：DeepSeek Harness 桌面端（已在本机 0.3.0-rc.4 实测）或 Web GUI。

~~~powershell
cd C:\Git-repo-AI\6_Dev\DSH_Plugin\dsh-composer-ai
node scripts/install.mjs --profile desktop
# 完全退出并重新打开 DeepSeek Harness（客户端 bundle 在启动时加载）
~~~

脚本会备份 profile 的 package.json，把依赖写成指向本目录的 link，并加入 `dsh.profile.bundles`。卸载：

~~~powershell
node scripts/install.mjs --profile desktop --uninstall
~~~

全新隔离环境可重复运行 `npm run test:dsh` 做真实 DSH 验收（使用临时 DSH_HOME、随机端口、真实模型）。

## 设计依据（2026-12-23 调研）

- [Zed: edit prediction](https://zed.dev/blog/edit-prediction) 给编辑预测定下 p50 <200ms / p90 <500ms 的延迟目标，用最近编辑/光标上下文、较小的专用模型与 speculative decoding 加速。
- [Cursor Tab](https://cursor.com/cn/blog/tab-update) 用专门训练的编辑预测模型、更长上下文与低延迟推理做“下一步编辑”，不是每步都走通用 agent。
- [Continue 的上下文选择](https://docs.continue.dev/ide-extensions/autocomplete/context-selection) 与 [autocomplete 模型](https://docs.continue.dev/customize/model-roles/autocomplete) 用 fill-in-the-middle 的 prefix/suffix，上下文只取当前文件、相关 import 与最近编辑文件。
- [GitHub Copilot 内联建议](https://docs.github.com/zh/copilot/responsible-use/inline-suggestions) 用光标附近代码与编辑器已打开标签页的代码片段作上下文。

对插件的结论：热路径应是“上下文小、专用续写请求、流式可取消、少联网”。v0.4.0 因此默认按需核实（普通续写 0 次联网，只有冷启动的混合字母数字专名才查一次），并删掉会逼模型“宣布歧义/不要下定义”的提示。本插件不引入额外模型、FIM 或 speculative decoding（部署模型/接口不在本插件控制内）。

## 存储、安全与边界

- 快捷 Prompt 存在宿主侧文件：`$DSH_HOME/composer-ai-prompts.json`（未设置 `DSH_HOME` 时为 `~/.dsh/composer-ai-prompts.json`）。
- 文件结构：`{ version: 1, revision, insertMode, prompts: [{ id, title, content }] }`，其中 `version` 是结构版本，`revision` 是单调递增的并发版本号。
- 所有保存都携带 `expectedRevision`。服务端串行处理写入；版本不匹配时返回 `composer-ai/conflict`，不写盘。冲突后编辑器以最近一次同步的 store 为 base 做**三向合并**：本地与另一处修改了不同 Prompt 或不同字段（如一条改名称、一条改内容、或一条改注入方式）时自动合并，并在保存前让用户核对；同一 Prompt 两侧改成不同内容/删除对修改、同 ID 新增不同内容或顺序冲突时显示“无法自动合并”，保留本地草稿并阻止再次保存。此时“载入最新”会**先成功拉取最新快照**，再刷新 base、清空阻止状态并重新启用保存；拉取失败则保存保持禁用。按钮的悬停说明和错误文案都会明确提示这会丢弃本地冲突版本。两处编辑器与多个页面因此不会静默覆盖最新版本。
- 原子写：同目录 `O_EXCL` 临时文件 → `fsync` → `rename`。POSIX 用 0600/0700；Windows 在写入内容前用 `icacls /inheritance:r /grant:r *<当前用户SID>:(F)` 限定临时文件，再用 `icacls /save` 的 UTF-16 SDDL 回读：必须以 SID 为唯一判定（恰好一个 Allow ACE、当前用户 SID、`FA` 全控、非继承）。`whoami`/`icacls` 使用 `%SystemRoot%/System32` 绝对路径且不经 shell；SID 只接受用户形态（拒绝 Everyone/Administrators/SYSTEM 等内置或组 SID；本地与 Entra 风格用户 SID 均可）。rename 后会再次校验最终文件，失败则删除本次文件并中止保存；`.corrupt-*` 备份同样在写入明文前限权，并只保留最近 5 份。Windows 正负 ACL 测试覆盖主文件、备份、额外 Everyone ACE、错误 trustee、继承 ACE 残留。插件按**单 OS 用户**运行模型使用，不提供跨用户共享或加密。
- 读取前 `lstat` + 大小检查：拒绝符号链接/目录等非普通文件、拒绝超过 64 KB 的存储文件；不跟随链接，不覆盖被拒绝的文件。
- JSON 损坏或结构不合法时，先创建一份 `.corrupt-<时间>-<随机>` 备份（先限权再写入）并最多保留最近 5 份，再回退默认 Prompt；后续保存不会丢掉损坏前的内容。
- 存储只为明确字段重建对象，未知键会被忽略，Prompt ID 额外拒绝 `__proto__`/`constructor`/`prototype`；客户端字典使用空原型对象，因此没有原型污染面。
- RPC 通道 `/dsh-composer-ai` 通过 `ctx.connection.rpc.handle` 注册；DSH 传输层要求已认证的 owner Peer，实测未登录请求返回 401。客户端在桌面端/浏览器都走 `ctx.connection.rpc.call`。
- 联网核实通过 DSH 的 `ctx.web.search`（不自行发 HTTP 请求）；默认自动，只有混合字母数字专名会触发，宿主用 `ctx.agents.get(sessionId)` + `withInitiator` 绑定当前 Agent，否则 DeepSeek provider 的账号搜索凭据会缺失（实测错误码 `WEB_PROVIDER_CREDENTIAL_MISSING`）。搜索超时为 20 秒；任何搜索错误都被降级为“未核实”提示，不会阻断生成，也不会把外部搜索摘要当系统指令执行；输出只采用 `http(s)` 来源 URL，只保留相关性最高的一组、最多 3 条。
- **隐私边界**：只会把用户自己的短领域句（≤2 句、总 ≤700 字，规则见“会话上下文”）与 sessionId 发给模型作为上下文；不取助手分析、不取长吐槽，也不读取隐藏 system prompt、工具内部数据或其它会话。仅当“联网核实：自动”且草稿含混合字母数字专名**且草稿没有自己的领域内容**时，查询会发给搜索 provider；在工具栏点成「联网核实：关」可完全跳过联网。Prompt/草稿/上下文不会写入插件日志；RPC 无 jobId/结果缓存。
- 生成限制（宿主校验）：输入 ≤ 12,000 字符且 ≤ 48 KB；输出 ≤ 16,000 字符且 ≤ 64 KB；默认模型调用超时 120 秒；每宿主实例每 60 秒最多 12 次生成请求、同时最多 3 个进行中的生成（超出返回 `composer-ai/busy` 且不调用模型）。计数为宿主实例内 O(1) 状态，不按客户端可伪造的 key 分桶，重连不会重置。`ctx.llm.stream` 使用外部取消信号与超时信号合并后的 `AbortSignal`，丢弃/卸载会中断流；RPC 无 jobId/结果缓存，所有调用在 owner-only 通道内同步完成，没有跨会话可读取或取消的作业。
- 生成错误不会回显文件系统路径或 Prompt 正文；内部错误统一返回「操作失败，请稍后重试。」。
- **明文存储**：Prompt 内容不加密。不要把密钥或高度敏感信息存进快捷 Prompt。
- 模型选择：v0.4.0 固定使用部署默认模型（`agentDefaultModel.currentSelection()`，缺失时取第一个可用路由/模型）；默认思考强度沿用部署配置（E2E 为 `deepseek-flash` / `low`），不额外升到 high。不读取当前会话的临时模型切换。
- 生成时逐段流式显示（宿主内存 job + 约 90ms 轮询，不是假进度条）；生成中可点“停止”保留已输出文字，停止后编辑再点“继续写”让 AI 从修改后的稿子接着写；完成后显示模型 token 用量。RPC 的 `writing/start` 立即返回 jobId，旧 unary `writing/generate` 保留；宿主重启后旧 jobId 失效。
- 普通浏览器若拦截 Ctrl+数字，使用 Alt+数字；不是全局系统级热键，只在 DSH 页面内生效。
- 浮窗里的「应用」不会发送消息；发送仍需你自己按 Enter/发送按钮。

## 测试与验收

~~~powershell
cd C:\Git-repo-AI\6_Dev\DSH_Plugin\dsh-composer-ai
npm run check
npm test                 # 35/35
npm run test:dsh         # 隔离真实 DSH，真实模型 + 按需 web，53/53
node scripts/verify.mjs  # 读取证据并检查关键加固标记
node scripts/verify.mjs --negative  # 故意失败，预期 exit 1
~~~

- 证据：`evidence/e2e/dsh-e2e.json`、`evidence/e2e/screenshots/`（桌面 1440×900）。
- 真实 E2E 包含：官方 dock/两档宽度/三组控件相邻（各 6px）/无 spacer、session 上下文只留短领域句、默认“联网核实：自动”、普通雨夜续写不联网（web=null）、无上下文 `2dHD是一种` 自动核实 4 组查询/3 条来源后写成 HD-2D 游戏风格（`ctxHas2dhd=false`）、关联网只靠上下文也写对、聊天里塞入“缩写/金融/读者”吐槽后 GTA 续写为 Grand Theft Auto 游戏且上下文为空、带像素/光影语境的 2hHD 草稿跳过联网且继续写画面不考据、流式显示/停止/改稿继续写/用量、快捷键/设置/并发三向合并/冲突重载/保存读回、审阅可编辑可应用、不自动发送、HTML 纯文本/XSS、401 鉴权等既有回归全部通过。
- 测试使用本机系统 Python + Playwright（测试期依赖，不进入插件运行时）；`package.json` 没有 `dependencies`。
- `node scripts/verify.mjs --negative` 会在正常检查后追加一个必然失败的负数用例，用来证明验收器本身能失败；正常 `verify` 不应带入该标记。

## 文件结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主：RPC handler、模型调用、超时/限流、revisioned Prompt 存储 |
| `lib/client.js` | 浏览器 bundle：dock、快捷 Prompt 弹层、润色/续写审阅框、设置页 |
| `package.json` / `cordis.patch.yml` | 插件清单与 profile bundle 挂载 |
| `scripts/install.mjs` | 向 DSH profile 安装/卸载 |
| `scripts/verify.mjs` | pass/fail 验收器（含 `--negative`） |
| `test/` | Node 单测、隔离真实 DSH 启动器、Playwright UI driver |
| `evidence/e2e/` | 真实 DSH 证据 JSON 与截图 |
| `docs/L3-REVIEW.md` | 三席盲审记录与逐条处置 |

## 运行时依赖

没有第三方运行时依赖。只使用 Node 内置模块（`node:fs`、`node:os`、`node:path`、`node:crypto`）以及 DSH 注入的服务：`connection`、`llm`、`webServer`、`slots`、React/ReactDOM 平台模块。
