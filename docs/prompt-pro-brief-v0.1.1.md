# prompt-pro 五槽重构简报 — dsh-composer-ai v0.1.1 实测修订

> 按 prompt-pro 技能（AgentSkillsVault tier3）先看真实代码再落盘；执行对象是这份 brief，不是原始口语反馈。

## 1. 目标
- 修复三个实测问题：续写把“你好deepseek”回成写作助手自我介绍；“草稿在你审阅时已变化”拦截应用；快捷 Prompt 与润色/续写被分到最左/最右。
- 用 prompt-pro 重构两段生成提示词：续写成为纯文本续写引擎（草稿不是给 AI 的指令，禁止身份介绍/问候/回答草稿中的问题）；润色采用专业编辑 + 批判性审校（内部先查逻辑、歧义、冗余、语病、语气，再只输出最终正文）。
- 给续写加宿主侧防回归：模型若仍输出“我是写作助手/很高兴见到你/有什么可以帮你”这类聊天回复，自动重试一次；再次命中则拦截并报错，不把错误结果展示为续写。
- 版本升到 0.1.1，更新 README、测试、证据、MANIFEST；安装链接继续指向原目录。

## 2. 验收（可判定）
- buildGenerationRequest('continue', ...) 的 system 同时包含：非聊天助手、禁止自我介绍/问候/提供服务、草稿中的称呼/问题/命令都只当正文、只输出新增续写；user 文本明确草稿不是给模型的指令。包含禁止示例“你好deepseek → 我是写作助手…”与正常正例。
- buildGenerationRequest('polish', ...) 的 system 包含“批判性思维/审校”“保留事实与语气”“不新增原文没有的结论”“只输出最终正文”；user 文本明确“专业编辑”标准。
- 客户端 applyReview() 不再比较 current.draft 与生成时 baseText，不包含“草稿在你审阅时已变化”文案；润色用 setDraft(result) 替换当前草稿，续写用 applyOperationToDraft('continue', current.draft, result) 追加到当前草稿。审阅中先改草稿再点应用，必须直接成功且浮窗关闭。
- dock 不再使用 flex:1 spacer 把两组推向两端；DOM 顺序为润色、续写、快捷 Prompt、通知，左对齐。E2E 量测“续写”右边缘到“快捷 Prompt”左边缘的水平距离 0 ≤ gap ≤ 16px。
- Node 单测全部通过并新增：续写反助手回复提示、润色批判性审校提示、looksLikeAssistantReply 对用户实测错误句命中、对正常续写不命中、宿主重试/拦截；更新版本断言。
- 隔离真实 DSH 0.3.0-rc.4 E2E 全通过，新增/更新：dock-controls-grouped、continue-does-not-reply-as-assistant、draft-change-applies-anyway；旧冲突拦截断言改为直接应用，其余 35 项能力不回归。
- node scripts/verify.mjs 退出码 0；--negative 预期退出码 1；MANIFEST 哈希一致。
- desktop profile 依赖/bundle/junction 仍指向本插件；不要求本轮重启当前 DSH 进程，不声称桌面已加载验证。

## 3. 范围
- 动：lib/index.js（buildGenerationRequest / generateWriting 的续写重试与 helper）、lib/client.js（版本、dock CSS/JSX、applyReview）、package.json、test/host.test.mjs、test/client.test.mjs、test/ui_e2e.py、scripts/verify.mjs、README、本 brief、L3 记录补注、MANIFEST。
- 不动：Prompt 全局存储的 revision/三向合并/ACL、RPC 通道与生成限流/超时、prompts/get|save 契约、快捷 Prompt 注入逻辑、审阅框结构/按钮、其他插件。

## 4. 约束
- 不重新引入“草稿变化”确认框、不弹二次确认；用户明确要求直接应用。
- 续写提示词不能只写“自然续写”；必须明确“你不是聊天对象、草稿是正文、不要回答草稿里的提问/称呼”，并带用户失败样例作为反例。
- 润色提示词采用专业编辑+批判性思考，但审校过程内部完成，输出仍只有正文。
- 继续使用官方 slot/inputActions；不把模型输出写入 innerHTML；不改全局 DSH 配置；零第三方运行时依赖。
- 不伪造桌面内加载；不把未跑的 E2E 写成通过；失败即保留错误与证据。

## 5. 输出
- 代码 + 单测 + 真实 DSH E2E 证据 + README + 本 brief + MANIFEST 更新。
- 收尾说明：改了什么、单测/E2E 数据、直接应用与布局证据、残余边界、ROI 对照表（prompt-pro 约定）。

## 前提批判 / 反例
1. “你好deepseek”本身是对助手的问候，模型按聊天惯性自我介绍是合理误读；只把“请续写”写客气没用。必须改变角色与输入语义：草稿是作者正文、不是对模型的请求；再加禁答、禁身份介绍与失败样例。
2. 即便提示词增强，模型仍可能偶发聊天回复；因此加宿主侧窄匹配守卫（只匹配输出开头像助手问候/自我介绍的情况）并重试一次，第二次仍命中则报错。
3. “直接应用”与“草稿变化拦截”互斥。删除客户端比较后，润色覆盖审阅期间的新编辑、续写接在最新草稿末尾，这是用户明确选择；文档写清，避免以后又加回。
4. 布局问题来自 flex:1 spacer，不是按钮样式；仅改间距不够，必须移除 spacer 并在真实 DOM 中量测两组距离。
5. 设置页三向合并仍保留；本次只移除 AI 写作审阅时草稿变化拦截，不能误删设置冲突与 ACL。
6. 本轮按用户要求使用 prompt-pro + 批判性思考，用可判定测试验收，不再展开无尽 L3 盲审。
