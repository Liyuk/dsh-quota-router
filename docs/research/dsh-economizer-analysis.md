# dsh-economizer 研究与 dsh-quota-router 对比

> 研究基线：
> - 第一方 `dsh-economizer`：[`wings1848/dsh-economizer`](https://github.com/wings1848/dsh-economizer)，固定提交 [`92e68b829997d2bb6a3deeb8e01541db1e8e5a94`](https://github.com/wings1848/dsh-economizer/tree/92e68b829997d2bb6a3deeb8e01541db1e8e5a94)。本机核对副本：`/tmp/dsh-economizer.8dRNR7`。
> - 当前仓库：[`Liyuk/dsh-quota-router`](https://github.com/Liyuk/dsh-quota-router)，固定提交 [`8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc`](https://github.com/Liyuk/dsh-quota-router/tree/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc)。
> - 本文只记录研究发现与候选结合点，不决定升级方案，也不修改产品源码。
>
> 文中“第一方源码”优先指上述仓库的源码、配置、测试和项目文档；社区索引只用于发现，不作为功能事实的依据。

## 1. 发现路径与研究范围

### 1.1 第一方项目定位

本机同级仓库扫描没有发现 `dsh-economizer`；通过 DSH 插件索引线索追到第一方仓库 `wings1848/dsh-economizer`，随后直接 clone 并以固定提交核对源码、README、文档、配置、测试和 CI。第一方 README 自己给出仓库地址、安装方式、项目边界和开发命令：[`README.md#L32-L54`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L32-L54)、[`README.md#L120-L157`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L120-L157)。

第一方项目文件覆盖：`README.md`、`README-zh.md`、`docs/architecture.md`、`docs/configuration.md`、`docs/experiments.md`、`docs/troubleshooting.md`、`src/deferred-load.mjs`、`src/matcher.mjs`、`agent.cordis.yml`、`preset.yml`、`cordis.patch.yml`、`package.json`、`tests/`、`.github/workflows/ci.yml`。仓库的包元数据声明 MIT、Node >=18、纯 ESM、零运行时依赖，并通过 `dsh.bundle.patch` 暴露 bundle 形态：[`package.json#L1-L19`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/package.json#L1-L19)、[`package.json#L32-L41`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/package.json#L32-L41)。

### 1.2 当前仓库文档惯例

当前仓库已有主题文档直接放在 `docs/`，包括 `PROJECT.md`、`configuration.md`、`strategy.md`、`task-aware-routing-plan.md`，没有既有 `docs/research/` 目录。因此本研究按用户指定的无惯例路径新增于 [`docs/research/dsh-economizer-analysis.md`](./dsh-economizer-analysis.md)。没有修改 `src/`、`lib/`、配置或测试产品代码。

## 2. dsh-economizer 的目标与边界

### 2.1 目标：减少每轮工具/技能 schema token，同时保持前缀缓存稳定

项目把自己定义为 DeepSeek Harness 的 token-saving preset：只常驻少量核心工具，其余工具、MCP 和技能按需发现/加载；加载内容通过消息尾部注入，`tools` 数组从启动到会话结束保持不变，从而避免加载工具时破坏前缀缓存：[`README.md#L1-L3`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L1-L3)、[`README.md#L12-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L12-L30)。

第一方文档明确指出，默认 DSH 会把 core + MCP + delegation + web 等完整 tool schema 放入每个请求，技能目录还会带来额外常驻开销；economizer 的解决方式是 core 常驻、延迟工具 name-only catalog、`tool_search`/`tool_load` 加载 schema，以及技能 name-only catalog + `skill_search`/`skill_load`：[`README.md#L12-L20`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L12-L20)。

### 2.2 不负责模型、provider、凭据或业务路由

项目 README/架构文档把它限定为宿主侧工具/技能可见性和注入层。它使用 DSH 的工具注册表、技能注册表、agent、system-prompt 和 `agent.inject` 等接口，不拥有 provider、模型路由、凭据、sandbox 或持久化：[`docs/architecture.md#L110-L119`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/architecture.md#L110-L119)、[`preset.yml#L4-L10`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/preset.yml#L4-L10)。

这与 dsh-quota-router 的职责边界正交：quota-router 只在 DSH 已注册的 native provider/model 路由中选择和恢复，不注册 provider、不保存凭据、不猜能力：[`docs/configuration.md#L1-L18`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/configuration.md#L1-L18)、[`src/index.ts#L146-L150`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L146-L150)。

## 3. dsh-economizer 架构与核心模块

### 3.1 两个源码模块

第一方 README 将实现概括为两个源码文件：`src/deferred-load.mjs` 是 DSH 插件，`src/matcher.mjs` 是独立、可被离线评测复用的检索匹配器：[`README.md#L71-L73`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L71-L73)。

#### `src/deferred-load.mjs`

核心插件导出 `name = 'deferred-load'` 和 `inject = ['agents', 'tools', 'systemPrompt', 'skills']`，并维护按 agent id 分键的 `loadedTools`、`loadedSkills` 状态：[`src/deferred-load.mjs#L43-L49`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L43-L49)、[`src/deferred-load.mjs#L104-L129`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L104-L129)。为长驻进程多会话状态设置 128 个 agent 的近似 LRU；没有会话销毁事件时，旧会话状态可能被淘汰，后续压缩重注退化为重新加载：[`src/deferred-load.mjs#L112-L127`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L112-L127)。

#### `src/matcher.mjs`

匹配器 v3 是纯函数模块，不依赖 DSH runtime。它实现 CJK 感知分词、描述子串/词形匹配、字段加权、停用词过滤、跨命名空间去重、技能严格 AND 后 OR 回退，并导出 scope 解析/过滤函数供插件和评测共同使用：[`src/matcher.mjs#L1-L25`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L1-L25)、[`src/matcher.mjs#L49-L64`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L49-L64)、[`src/matcher.mjs#L228-L295`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L228-L295)。

### 3.2 常驻集合与延迟集合

`CORE` 固定 11 个工具：bash/read/write/edit/glob/grep、ask_user_question、skill_search、skill_load、tool_search、tool_load；`GUARANTEED` 固定 8 个工具：exit_plan_mode 与 7 个 cordis 管理工具。`skill` 被 `REPLACED` 排除，因为由 skill_search/skill_load 取代：[`src/deferred-load.mjs#L51-L72`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L51-L72)。

非 MCP 延迟工具以空描述、空参数的 name-only stub 留在 `tools` 数组；MCP 工具不进入数组，而是按服务器折叠为 `mcp__server__* (N)` 的 system catalog 行：[`src/deferred-load.mjs#L170-L225`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L170-L225)。该设计的关键不是“工具完全消失”，而是保留可发现性，同时避免把完整 schema 放入稳定前缀。

### 3.3 请求组装过滤与尾部注入

插件监听 `system-prompt/assemble`，让每次请求的 `tools` 结果恒为 `CORE ∪ GUARANTEED ∪ 非 MCP stub`；过滤异常时退回完整 catalog，优先保证会话可用而不是节省 token：[`src/deferred-load.mjs#L268-L296`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L268-L296)、[`docs/troubleshooting.md#L5-L8`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/troubleshooting.md#L5-L8)。

`tool_search`/`tool_load` 找到工具后，把精简 schema 通过 `agent.inject` 追加为 user 消息，工具数组不变；工具执行仍按注册表按名查找：[`src/deferred-load.mjs#L152-L161`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L152-L161)、[`src/deferred-load.mjs#L420-L528`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L420-L528)。每次检索最多加载 6 个工具，单 agent 总加载上限 30 个：[`src/deferred-load.mjs#L68-L72`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L68-L72)。

### 3.4 技能目录与技能加载

插件从 DSH 内置的完整 `<available_skills>` catalog 中剥离旧的 `skill-catalog` 注入，在 system section 中按 agent scope 惰性生成确定性 name-only 技能目录；`skills/change` 会清空缓存，下次组装重算：[`src/deferred-load.mjs#L227-L266`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L227-L266)、[`src/deferred-load.mjs#L298-L310`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L298-L310)。`skill_search` 返回匹配摘要；`skill_load` 取得完整正文并追加到消息尾部：[`src/deferred-load.mjs#L530-L590`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L530-L590)。

### 3.5 压缩后的重注与幂等

监听 `session/event` 的 `compaction/end`，以微任务推迟注入，避免在 session append 持有期重入；对已加载工具 schema 与技能正文执行尾部重注。工具批次使用全局单调序号生成唯一 id，并通过待处理队列内容检查避免重复注入：[`src/deferred-load.mjs#L312-L365`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L312-L365)、[`src/deferred-load.mjs#L368-L417`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L368-L417)。

### 3.6 动态索引

延迟工具列表不硬编码。启动和 `tools/change` 时，插件读取全局及 agent scope 的 `ctx.tools.schemas()` 并重建 MCP 分组与非 MCP stub；技能则使用带 scope 的 `ctx.skills.list()`：[`src/deferred-load.mjs#L181-L225`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L181-L225)、[`src/deferred-load.mjs#L240-L263`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L240-L263)。

## 4. dsh-economizer 的策略、数据流与配置

### 4.1 策略规则

- 固定常驻 CORE/GUARANTEED；延迟工具按发现或显式名字/scope 加载。
- `tool_search` 采用词法评分：工具名 > namespace/server > 描述；CJK 二元组、词形和子串都有专门处理；跨 namespace 强匹配时做多来源覆盖；技能优先要求所有有意义词命中：[`src/matcher.mjs#L12-L21`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L12-L21)、[`src/matcher.mjs#L175-L225`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L175-L225)。
- 查询支持 `mcp:<server>`、`subagent:<能力>`、`dsh:<关键字>` 等 scope 前缀：[`src/matcher.mjs#L81-L127`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/matcher.mjs#L81-L127)。
- 发生插件内部错误时倾向降级为完整工具暴露；达到 `MAX_LOADED` 后不再增加工具：[`docs/troubleshooting.md#L15-L20`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/troubleshooting.md#L15-L20)、[`docs/troubleshooting.md#L26-L37`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/troubleshooting.md#L26-L37)。

它不是模型成本/质量策略，也没有 provider tier、quota、余额、模型能力评估或 fallback chain 配置；`docs/configuration.md` 只说明当前上限和匹配器停用词/范围语义，且明确这些常量目前定义在源码顶部、尚未改成插件 config：[`docs/configuration.md#L1-L27`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/configuration.md#L1-L27)。

### 4.2 数据流

```text
DSH tools/skills registry
  ├─ boot + tools/change/skills/change
  └─ rebuild deterministic indexes
       │
       ▼
system-prompt/assemble
  ├─ tools = CORE + GUARANTEED + non-MCP name stubs
  ├─ MCP server groups in system section
  └─ skill name-only index in system section
       │
       ▼
model calls tool_search/tool_load or skill_search/skill_load
       │
       ├─ matcher ranks catalog
       ├─ loaded state keyed by agent id
       └─ agent.inject appends schemas/instructions to conversation tail
       │
       ▼
model calls deferred tool by name; DSH registry executes it
       │
       ▼
compaction/end
  └─ loaded schemas/skills re-injected idempotently at tail
```

上述每一段分别由第一方实现和架构文档覆盖：工具索引/过滤 [`src/deferred-load.mjs#L170-L225`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L170-L225)、组装过滤 [`src/deferred-load.mjs#L268-L296`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L268-L296)、加载 [`src/deferred-load.mjs#L420-L590`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L420-L590)、压缩重注 [`src/deferred-load.mjs#L368-L417`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L368-L417)。

## 5. 配置、安装形态与 UI

### 5.1 两种安装形态

README 给出两种互斥安装方式：

1. agent preset：clone 到 `~/.dsh/.agent-presets/dsh-economizer`，在 preset picker 选择“省钱模式”；
2. global bundle：`dsh plugin --profile web add https://github.com/wings1848/dsh-economizer`，由 `dsh.bundle` 自动把 patch 放入 web profile bundle layer。

证据：[`README.md#L32-L54`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L32-L54)、[`cordis.patch.yml#L1-L13`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/cordis.patch.yml#L1-L13)。项目明确禁止两种同时使用，因为会重复注册 `tool_search`/`skill_search`：[`cordis.patch.yml#L4-L8`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/cordis.patch.yml#L4-L8)。

### 5.2 preset 组合

`agent.cordis.yml` 将 deferred-load 放在文件前部，并注释掉 `@deepseek-ai/dsh-tool-skill`，因为 economizer 自己提供 `skill_search`/`skill_load` 并剥离完整技能 catalog；同挂会双注册：[`agent.cordis.yml#L21-L36`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/agent.cordis.yml#L21-L36)、[`agent.cordis.yml#L94-L109`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/agent.cordis.yml#L94-L109)。preset 还组合标准 persona、filesystem、jobs、goal、compaction、delegation、web 等服务，但 host-plane 的 registry/sandbox/persistence/model route 不由 preset 接管：[`preset.yml#L1-L4`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/preset.yml#L1-L4)、[`agent.cordis.yml#L38-L60`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/agent.cordis.yml#L38-L60)。

### 5.3 UI 与可观测性

第一方项目没有自己的 Settings Web UI、配置后端、遥测 ledger 或业务统计面板；配置主要是源码常量和 preset/bundle 清单。可观测/排障手段是日志前缀 `[tool-search]`、`cordis_inspect what:"tools"/"events"`、会话日志中的工具数量、以及离线实验脚本：[`docs/troubleshooting.md#L39-L44`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/troubleshooting.md#L39-L44)、[`docs/experiments.md#L25-L32`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/experiments.md#L25-L32)。

README/实验文档报告作者环境的 67 工具测量：工具 schema 约从 16,443 token 降到 6,342 token（加载 7 个后），新会话技能目录约 9KB/轮被 name-only 列表替代，加载工具时 0 次 cache invalidation：[`README.md#L22-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L22-L30)、[`docs/experiments.md#L5-L19`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/experiments.md#L5-L19)。这些是作者环境测量，不应直接当作所有 DSH 部署的保证。

## 6. 测试与验证方式

### 6.1 economizer 测试

包脚本的 `npm test` 运行三套离线门禁：search、generalization、cache-stable；另外提供 compaction 和 behavior（真实后端/ dry-run）测试：[`package.json#L32-L41`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/package.json#L32-L41)、[`README.md#L120-L137`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L120-L137)。

测试重点是：

- `eval-search.mjs`：匹配器 recall@K、precision@K、首个正确位置、负例；
- `eval-generalization.mjs`：18 条从未参与调参的盲测 + 32 条兼容回归；
- `eval-cache-stable.mjs`：目录确定性、keep 集恒定、加载前后 tools SHA-1 指纹不变、技能目录 name-only、不泄露 description；
- `eval-compaction.mjs`：真实 backend 的压缩重注门禁（README 标注不进 CI）；
- `eval-behavior.mjs`：真实行为端到端评测，模型不直接命名工具，由能力搜索/加载/调用来测召回、无效搜索、成本。

测试 README 说明 fixture 来自真实注册表 dump，并要求新增匹配规则同时增加 JSON 用例、重跑盲测避免过拟合：[`tests/README.md#L1-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/README.md#L1-L30)、[`tests/README.md#L32-L62`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/README.md#L32-L62)。

`eval-cache-stable.mjs` 明确模拟并断言加载前后 tools 数组 SHA-1 相同、MCP 永不进入 tools 数组、非 MCP 延迟工具保持 stub、技能目录不影响 tools 指纹：[`tests/eval-cache-stable.mjs#L147-L182`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/eval-cache-stable.mjs#L147-L182)、[`tests/eval-cache-stable.mjs#L184-L221`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/eval-cache-stable.mjs#L184-L221)。

### 6.2 CI

CI 使用 Ubuntu + Node 20，不安装依赖，执行 syntax check、recall@K、泛化/兼容性和 cache-stability 三项门禁：[`.github/workflows/ci.yml#L9-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/.github/workflows/ci.yml#L9-L30)。

### 6.3 quota-router 测试基线

当前仓库是 TypeScript + Vitest + DSH AgentLoop acceptance，脚本包括 `pnpm test`、`pnpm accept:router`、`pnpm check`、`pnpm build`：[`package.json#L34-L41`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/package.json#L34-L41)。README 报告 44 项单测/集成和真实 AgentLoop 验收：[`README.md#L146-L156`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L146-L156)。测试与文档覆盖 route selection、ledger、subtask lease、client catalog、integration 和 AgentLoop，但没有 economizer 的 cache-prefix 指纹门禁；这是结合后新增验证面的候选，而不是当前已验证事实。

## 7. dsh-quota-router 当前基线

### 7.1 v0.1 source/profile 路由

quota-router 将全局 `sources[].priority` 与每个任务 profile 的 `modelBySource` 正交组合成候选链；profile 按声明顺序 first-match，候选按 source priority 排序；候选须经过 DSH 原生 route validation 和 cooldown/autoEligible 过滤：[`docs/PROJECT.md#L23-L52`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/PROJECT.md#L23-L52)、[`src/config.ts#L117-L173`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/config.ts#L117-L173)。

失败策略是 forward-only：稳定 QUOTA/auth/401/403 立即前进；429/5xx/timeout/transport 等瞬态先交由正常 retry，达到阈值后 cooldown/fallback；other 不切换：[`src/router.ts#L3-L29`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/router.ts#L3-L29)、[`docs/configuration.md#L98-L103`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/configuration.md#L98-L103)。运行时在 `agent/pre-step` 中识别用户消息、等待 native validation、选择并应用路线，在失败 hook 中按 turn 保存的 profile/candidate identity 恢复：[`src/index.ts#L311-L339`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L311-L369)。

### 7.2 状态、账本与可观测性

quota-router 为 agent/turn 保留运行时决策、cooldown、transient failure 计数和最多 64 个 turn 的路线使用映射；ledger 默认上限 200，可记录 selection、fallback/cooldown 和按 tier 聚合的 input/output/cache/reasoning token：[`src/index.ts#L163-L187`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L163-L187)、[`src/ledger.ts#L3-L56`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/ledger.ts#L3-L56)。它输出 logger 事件并提供只读 `quota_router_status` runtime tool；配置 UI 只预览配置，不声称实时健康：[`src/index.ts#L276-L309`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L276-L309)、[`docs/configuration.md#L18-L18`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/configuration.md#L18-L18)、[`README.md#L37-L46`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L37-L46)。

### 7.3 Settings UI 与 Web 后端

quota-router 注册 `quota-router` settings namespace，使用 live settings，安装专属 Web settings route，并通过 revision 乐观锁保存：[`src/index.ts#L150-L163`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L150-L163)、[`src/web.ts#L90-L153`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/web.ts#L90-L153)。Web 后端限制 same-origin、JSON content type、512 KiB body、no-store/CSP/nosniff，并对 revision 冲突返回 409：[`src/web.ts#L31-L76`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/web.ts#L31-L76)、[`src/web.ts#L121-L141`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/web.ts#L121-L141)。

### 7.4 task-aware 子任务路由是已实现的独立导出，但设计文档仍区分 v0.1 与后续目标

`SubtaskRouter` 消费显式 `taskId/subtaskId/contractVersion/contractHash/taskClass/complexity/precision`，通过 model policy、allowedModels、preferredModel、native availability 建立 subtask model lease，并对 transient failure retry、基础设施 fallback、critical/manual 行为和 outcome telemetry 负责：[`src/subtask.ts#L30-L172`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/subtask.ts#L30-L172)、[`src/subtask.ts#L246-L335`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/subtask.ts#L337-L415)。文档同时说明公开 v0.1 source/profile 路由与 task-aware 设计目标要区分，避免把 Planner、Judge、context compaction 或跨 Harness orchestration 误算进 router：[`docs/task-aware-routing-plan.md#L1-L11`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L1-L11)、[`docs/task-aware-routing-plan.md#L53-L65`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L53-L65)。

## 8. 对比结论：重叠、互补与冲突

### 8.1 互补边界

| 层 | dsh-economizer | dsh-quota-router | 结论 |
| --- | --- | --- | --- |
| 工具/技能上下文 | 工具 schema、MCP catalog、技能正文的延迟可见性与尾部注入 | 不改上下文、不做 compaction、不管理 tool schema | 高度互补 |
| 模型/来源路由 | 不涉及 | profile/source priority、native validation、cooldown、fallback、model lease | 高度互补 |
| 资源观测 | cache-stability 实验、工具加载/日志 | route ledger、cooldown、tier usage、status tool | 可组合但维度不同 |
| UI | 无独立 Settings UI | Quota Router Settings UI + runtime status | 无直接 UI 重叠 |
| 配置 | 源码常量、preset/bundle composition | live `quota-router` settings namespace | 形态不同 |
| 测试 | matcher recall、cache prefix、compaction re-injection、behavior eval | Vitest 单测/集成、AgentLoop fallback、TS check/build | 可互补，不应混为同一指标 |

### 8.2 直接重叠点

1. **都作为 DSH Cordis bundle/plugin 注入**：economizer 的 `cordis.patch.yml` 插入 `deferred-load`，quota-router 的 [`cordis.patch.yml#L1-L4`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/cordis.patch.yml#L1-L4) 插入 quota-router。若两个 bundle 都启用，关键不是业务算法相同，而是组合顺序、服务注册和 waterfall 监听顺序。
2. **都依赖 DSH 的 tool/agent/session 运行时**：economizer 监听 `system-prompt/assemble`、`agent/pre-step`、`session/event`、`tools/change`、`skills/change`；quota-router 至少监听 `agent/pre-step`、失败/usage/session 相关事件并安装模型选择。两者都可能触及同一 agent turn 生命周期，但预期写入的对象不同。
3. **都提供模型可见的工具**：economizer 保证 `tool_search`、`tool_load`、`skill_search`、`skill_load` 常驻；quota-router 的 `quota_router_status` 不是 economizer CORE，因此在 economizer 下可能成为 name-only stub，需先加载后调用。这不等于功能冲突，但会改变模型发现 status 工具的交互路径。

### 8.3 已知冲突与排除项

- **economizer 与 `dsh-tool-skill` 冲突是第一方已知冲突，不是 quota-router 冲突**：economizer 明确要求替换/注释 `dsh-tool-skill`，否则 `skill_search`/`skill_load` 重复注册或完整技能目录重新注入：[`docs/architecture.md#L84-L89`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/architecture.md#L84-L89)。
- **economizer 两种安装形态不可同时启用**：preset + global bundle 会双注册其发现工具：[`cordis.patch.yml#L4-L8`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/cordis.patch.yml#L4-L8)。
- **未发现第一方证据表明 quota-router 与 economizer 名称/服务直接重复**。因此不能把“存在同一 DSH host”直接写成已证实冲突；下列部分是需要在目标 DSH 版本中验证的迁移风险。

## 9. 候选结合点（仅研究发现，不是升级决定）

### 9.1 同时安装、职责分层

最小结合方式是保持两个包独立：economizer 负责请求中工具/技能 schema 的 resident/deferred/injected 机制；quota-router 负责 profile/source/model 的选择、native validation、retry/fallback、cooldown、ledger。两者分别有第一方职责边界：economizer [`docs/architecture.md#L110-L119`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/architecture.md#L110-L119)，quota-router [`docs/configuration.md#L7-L18`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/configuration.md#L7-L18)。

候选验证条件：两个 bundle/preset 只各注册一次；economizer 的 assemble 过滤不丢失 quota-router 需要的工具；quota_router_status 的 deferred 行为符合使用习惯；quota-router 的 model selection/failure hooks 在 economizer 的 prepend waterfall 下仍得到预期顺序。

### 9.2 把“工具 token 节省”与“路由资源成本”分开统计，再做关联

economizer 已有工具数、schema token、cache hit/stability、加载次数等实验数据；quota-router 已有 route/fallback/recovery、tier usage、模型 token、latency 和 outcome 维度。候选是通过 session/turn/agent 标识做离线关联，而不是让任一插件读取对方内部状态：economizer [`docs/experiments.md#L5-L19`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/experiments.md#L5-L19)，quota-router [`docs/task-aware-routing-plan.md#L487-L544`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L487-L544)。

重要边界：economizer 的“少了 schema token”不等于 quota-router 的“少了模型资源成本”；accepted outcome、返工、fallback 仍需上层验收器提供，不能由工具缓存实验单独推导节省。

### 9.3 在组合测试中增加 cache-stability + routing acceptance 双门禁

候选增加一个组合 fixture/真实 DSH 验收：固定工具注册表和 profile/source 配置，验证：

1. `tool_search`/`tool_load` 后 tools 指纹不变；
2. `quota_router_status` 可发现、加载并调用；
3. 同一轮 quota failure 仍按 profile/candidate identity fallback；
4. fallback 后下一轮的工具 schema/skill injection 仍可用；
5. compaction 后两侧状态都恢复且不重复注入。

其中 1、5 是 economizer 已有门禁思路，3 是 quota-router 现有 AgentLoop 验收方向；两者目前分别测试，尚无第一方组合测试事实。economizer cache gate [`tests/eval-cache-stable.mjs#L159-L182`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/eval-cache-stable.mjs#L159-L182)，quota-router acceptance script [`package.json#L34-L41`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/package.json#L34-L41)。

### 9.4 把 quota_router_status 加入“可选常驻/组合 profile”研究清单

economizer 的 CORE/GUARANTEED 是源码固定集合：[`src/deferred-load.mjs#L51-L72`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L51-L72)。因此现状下 status tool 会进入延迟目录；这可节省常驻 token，但可能降低故障排查的可达性。候选不是直接改产品代码，而是先确认 DSH 的 `quota_router_status` 使用频率、是否应通过 scope/name-only stub 发现，以及是否需要由组合 preset 明确说明“先 tool_load 再查询”。

### 9.5 研究“按 preset 选择”与“全局 bundle”对多会话语义的影响

economizer 自己区分 per-session opt-in preset 与 profile-wide global bundle，且明确二选一；quota-router 的 bundle patch 是直接插入宿主插件、其 Settings 是 live 全局 namespace。候选比较不同安装组合下：哪些 session 应共享 quota policy，哪些 session 只启用 economizer；不要把 economizer 的 agent-local loaded state 与 quota-router 的 process/plugin-level settings/ledger 误当成同一生命周期：economizer [`README.md#L32-L54`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L32-L54)、quota-router [`src/index.ts#L150-L170`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L150-L170)。

## 10. 迁移风险与待验证事项

以下是从第一方代码边界推导出的风险/验证项，不能当成已经发生的故障：

1. **监听顺序风险**：economizer 在 `system-prompt/assemble` 使用 `{ prepend: true }`，并在 `agent/pre-step` 使用 `{ prepend: true }`；quota-router 也在 `agent/pre-step` 做 profile matching/selection。需要针对实际 Cordis waterfall 顺序验证两者是否都能看到完整的 entered messages，以及 economizer 剥离 `skill-catalog` 后 quota-router 的用户消息识别是否不受影响：economizer [`src/deferred-load.mjs#L268-L296`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L268-L296)、quota-router [`src/index.ts#L311-L339`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L311-L339)。
2. **工具可见性风险**：economizer 会把绝大多数工具变成 stub/MCP system group。若 quota-router status、未来控制工具或外部观测工具依赖模型直接调用，需要验证加载发现路径；economizer 的安全阀是“按名直调仍由注册表执行”，但模型未必知道名字：[`src/deferred-load.mjs#L420-L463`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L420-L463)。
3. **全量注册表并集风险**：economizer `rebuildIndex` 合并全局及各 agent 的工具视图；其 troubleshooting 文档把子代理工具串入主会话目录列为潜在 P1。quota-router 同时支持 subagent selection，因此组合场景需验证 status/route 工具不会因 scope 串入而错误展示：[`src/deferred-load.mjs#L181-L190`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L181-L190)、[`docs/troubleshooting.md#L26-L37`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/troubleshooting.md#L26-L37)。
4. **生命周期/状态风险**：economizer loaded state 按 agent id 且有 128 agent LRU，quota-router legacy runtime 按 agent WeakMap、turn map 最多 64；两者淘汰、压缩和 session resume 语义不同。需要验证 compaction/end、session resume、subagent fork 后的状态是否仍可复现：economizer [`src/deferred-load.mjs#L104-L129`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L104-L129)、[`src/deferred-load.mjs#L368-L417`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L368-L417)、quota-router [`src/index.ts#L175-L187`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L175-L187)。
5. **降级交互风险**：economizer assemble 失败时暴露完整工具以保住会话；quota-router native validation/route failure 时保留 DSH 原错误或不应用选择。二者的失败是不同层级，组合测试要确认 economizer 的 fail-open 不会掩盖 quota-router 的 route validation 问题，也不会让 status/route 结果被错误归因：economizer [`src/deferred-load.mjs#L285-L295`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L285-L295)、quota-router [`src/index.ts#L203-L239`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L203-L239)。
6. **版本/宿主接口风险**：economizer 要求 Node >=18、依赖宿主运行时接口；quota-router 当前 package engines 为 Node 22.19+ 或 >=24，并依赖 DSH rc.6 peers。即使两个包独立可装，也需按同一 DSH/Node 组合验证 bundle/preset load：economizer [`package.json#L5-L10`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/package.json#L5-L10)，quota-router [`package.json#L1-L12`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/package.json#L1-L12)、[`package.json#L66-L83`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/package.json#L66-L83)。
7. **指标解释风险**：economizer 的测量以 schema token/cache prefix 为主，quota-router 以 route/fallback/model token/accepted outcome 为主。不能把两套数字直接相加成“总节省”；需要统一 session/turn、输入输出 token、cache read/write、fallback/rework 口径：economizer [`docs/experiments.md#L1-L3`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/experiments.md#L1-L3)、quota-router [`docs/task-aware-routing-plan.md#L546-L564`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L546-L564)。

## 11. 研究结论摘要

1. `dsh-economizer` 的第一方仓库已确认为 [`wings1848/dsh-economizer`](https://github.com/wings1848/dsh-economizer)，其核心是“固定 tools 前缀 + 尾部注入 schema/技能”的上下文 token/cache 优化，不是模型或 provider 路由器。
2. 它的核心实现只有 `deferred-load.mjs` + `matcher.mjs`，配置以 `CORE/GUARANTEED/MAX_LOADED/MAX_PER_SEARCH` 等源码常量和 preset/bundle composition 为主；没有自己的 Settings UI、credential manager 或 route ledger。
3. 它的验证方式比一般插件更偏离线行为门禁：matcher recall/generalization、tools fingerprint/cache stability、compaction re-injection，CI 运行其中三类；作者环境的节省数值是测量结果，不是普遍保证。
4. `dsh-quota-router` 当前负责另一层：DSH-native source/profile/model selection、native validation、forward-only retry/fallback、cooldown、ledger、Settings UI、status tool，以及独立的 task-aware subtask lease。
5. 两者的首选结合方式是保持职责分层、分别启用并增加组合验收，而不是把 economizer 的检索器或上下文注入逻辑迁移进 quota-router。
6. 关键迁移风险集中在 Cordis hook 顺序、工具可见性（尤其 `quota_router_status`）、全局/agent scope、压缩与 session 生命周期、bundle/preset 双重安装以及指标口径；本文未把这些风险表述为已发生冲突。
