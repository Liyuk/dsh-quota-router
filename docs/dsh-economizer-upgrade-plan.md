# dsh-quota-router 吸收 dsh-economizer 优点的升级方案

> 状态：设计方案；本轮已实现其中的 rc.8 迁移、稳定 fingerprint、bounded receipt、Subtask/Web seam 测试和本地组合契约 fixture。
>
> 依据：[`docs/research/dsh-economizer-analysis.md`](./research/dsh-economizer-analysis.md) 的第一方研究；`dsh-economizer` 固定研究提交为 [`92e68b8`](https://github.com/wings1848/dsh-economizer/tree/92e68b829997d2bb6a3deeb8e01541db1e8e5a94)，当前 `dsh-quota-router` 基线为 [`8cc981c`](https://github.com/Liyuk/dsh-quota-router/tree/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc)。
>
> 核心结论：**不要把 dsh-economizer 的 deferred-load、matcher 或 compaction 注入逻辑复制进 quota-router。** 应吸收的是它的接口纪律、确定性索引、稳定前缀验证、幂等状态恢复和离线行为门禁；两个模块继续在不同 seam 上协作。

## 1. 目标与非目标

### 1.1 目标

把当前插件升级为一个更容易与 DSH 运行时插件组合的深模块：

1. 保持 `dsh-quota-router` 现有的 policy-only 定位：只负责已注册 provider/model 的候选选择、失败分类、有限 fallback、cooldown、ledger 和 task-aware lease。
2. 让 quota-router 与 dsh-economizer 在同一个 DSH agent 中可预测地共存：每个 hook 的写入者、执行顺序、失败语义和工具可见性都有明确契约。
3. 把“上下文 schema 成本”“模型资源成本”“任务结果质量”分成三个可关联但不互相越权的观测维度。
4. 用确定性 fingerprint、可回放事件和组合 acceptance，把“看起来省钱”变成可以复现、回归和解释的工程指标。
5. 将未来的 context-cost 信号留在离线策略环路中；在证据不足前，不让它在运行时偷偷重排候选链。

### 1.2 非目标

本升级不做以下事情：

- 不把 `dsh-economizer` 作为 quota-router 的运行时依赖；
- 不在 quota-router 中注册 `tool_search`、`tool_load`、`skill_search` 或 `skill_load`；
- 不复制 `src/deferred-load.mjs` 的工具过滤、skill catalog、尾部注入或 compaction 重注实现；
- 不复制 `src/matcher.mjs` 作为新的任务分类器，也不让 router 用 LLM 猜模型能力；
- 不接管 provider、credential、模型目录、adapter retry、sandbox 或 context compaction；
- 不把 schema token 减少量直接等同为模型调用成本节省；
- 不实现 Planner、Judge、语义质量判断、自动 repair 或自动 replan；
- 不在本阶段引入第三方价格查询、余额查询或跨插件共享可变状态。

这些限制延续当前项目的职责声明：[`README.md#L26-L35`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L26-L35)、[`docs/task-aware-routing-plan.md#L44-L65`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L44-L65)，也符合 economizer 将自己限定为工具/技能可见性层的说明：[`dsh-economizer/docs/architecture.md#L110-L119`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/architecture.md#L110-L119)。

## 2. 设计判断：吸收原则，不吸收实现

`dsh-economizer` 的价值不在于它提供了另一个模型路由算法，而在于它把复杂性放进了一个小的外部接口后面：稳定的 `tools` 前缀、按需加载、按 agent 的状态、幂等尾部注入和离线评测。其插件让 `tools` 数组保持稳定，按需内容通过 `agent.inject` 追加，并在 compaction 后重注已加载内容：[`dsh-economizer/README.md#L1-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L1-L30)、[`dsh-economizer/src/deferred-load.mjs#L268-L296`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L268-L296)、[`dsh-economizer/src/deferred-load.mjs#L368-L417`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L368-L417)。

对 quota-router 的正确吸收方式是：

| economizer 的做法 | quota-router 的对应升级 | 不应做的事 |
| --- | --- | --- |
| 固定、确定性的工具前缀 | 对解析后的候选链和策略版本生成稳定 fingerprint | 不把工具 schema 放进路由模块 |
| 动态 registry 重建索引 | 把 native validation 结果转换为确定性的候选快照 | 不读取或重建 economizer 的工具索引 |
| 按 agent 保存 loaded state | 明确 agent/turn/subtask 三种路由状态的所有权与生命周期 | 不共享两个插件的可变 map |
| compaction 后幂等重注 | 路由事件/receipt 幂等、可回放，恢复后不重复记账 | 不监听 compaction 并改写 session history |
| fail-open 暴露完整工具 | 观测/组合适配器失败时不阻断原有 DSH 路由和错误 | 不用 fail-open 掩盖候选校验失败 |
| recall、泛化、cache-stability 门禁 | 路由 fingerprint、组合 hook 顺序、fallback acceptance 门禁 | 不只用单元测试证明插件组合安全 |

这是深模块设计：调用方只需要知道“给定请求和当前 host snapshot，取得一个 immutable route decision”，而不用知道候选展开、优先级、native 校验、冷却和故障状态如何协同。深度来自 seam 的 leverage 与 locality，而不是增加公开类型数量。

## 3. 目标领域边界与 seam

### 3.1 三个相邻但独立的模块

```text
┌─────────────────────────────────────────────────────────────┐
│ DSH Host                                                    │
│ provider / credential / model catalog / retry / session     │
└───────────────┬───────────────────────────────┬─────────────┘
                │                               │
                ▼                               ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│ Context Visibility Module     │  │ Quota Routing Module          │
│ dsh-economizer                │  │ dsh-quota-router              │
│                              │  │                              │
│ stable tools prefix          │  │ profile/source candidate chain│
│ tool/skill discovery/loading  │  │ native validation              │
│ tail injection + re-injection│  │ retry/fallback/cooldown        │
└───────────────┬──────────────┘  │ turn identity + subtask lease │
                │                 └───────────────┬──────────────┘
                └──────────────┬──────────────────┘
                               ▼
                    ┌──────────────────────────┐
                    │ Observation / Evaluation │
                    │ shared IDs, receipts     │
                    │ no shared mutable state  │
                    └──────────────────────────┘
```

- **Context Visibility Module** 的 seam 是 `system-prompt/assemble`、工具/技能 registry 和 `agent.inject`。它的 implementation 属于 economizer。
- **Quota Routing Module** 的 seam 是 `agent/pre-step`、request header/model selection、request error 和 usage event。它的 implementation 属于 quota-router。当前实现的入口和运行时状态位于 [`src/index.ts#L150-L187`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L150-L187)、[`src/index.ts#L311-L451`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L311-L451)。
- **Observation / Evaluation Module** 只消费不可变事实。它不是两个插件的“共享 service”，也不拥有路由或工具状态；它可以由 quota-router 自己实现 in-memory adapter，也可以由外部 dsh-agent-suite ledger adapter 消费。

### 3.2 组合契约：小 interface，深 implementation

新增的组合能力建议先抽象成一个内部/文档化的 `HostCompositionContract`，而不是新增一个跨插件依赖：

```ts
type HostCompositionContract = {
  sessionId: string
  agentId: string
  turnId: string
  hookOrder: readonly string[]
  routeDecisionFingerprint: string
  toolsFingerprint?: string
  compositionMode: 'router-only' | 'economizer+router'
}
```

它的 interface 只回答五个问题：

1. 当前 turn 使用的是哪个 route decision；
2. 在什么 agent/session/turn 身份下产生；
3. 当前组合的 hook 顺序是什么；
4. tools 前缀是否保持稳定（如果 host 提供该事实）；
5. 当前是否处于组合模式。

其 implementation 负责把 Cordis 注册顺序、route decision、tools fingerprint 和恢复事件归一化为可测试快照。调用方不应依赖具体 waterfall 实现。只有当 DSH 暴露可稳定读取的 hook 元数据时，才填充 `hookOrder`；否则记录 `unknown` 并让 acceptance test 直接验证行为，不伪造顺序事实。

这是一条真实 seam：economizer 和 quota-router 都挂在同一个 DSH host，并分别使用 `agent/pre-step` 等生命周期；研究已识别两侧的监听顺序、工具可见性和 fail-open 交互风险，但没有证据表明存在同名服务直接冲突：[`docs/research/dsh-economizer-analysis.md#L195-L205`](./research/dsh-economizer-analysis.md#L195-L205)。

## 4. 核心模块升级设计

### 4.1 `RoutePlanner`：隐藏候选链展开和健康过滤

当前配置已经把全局 `sources[].priority` 与 profile 的 `modelBySource` 正交展开，并在 native validation、cooldown 和 auto eligibility 后选择候选：[`src/config.ts#L117-L173`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc)。下一步应把这个行为集中到一个深模块，而不是让 hook handler 继续同时承担解析、校验、状态变更和 request mutation。

建议的外部 interface：

```ts
type RoutePlanner = {
  plan(input: {
    request: RouteRequest
    policy: PublishedPolicy
    host: NativeHostSnapshot
    health: RouteHealthSnapshot
  }): RouteDecision | RouteFailure
}
```

Interface 的完整契约包括：

- `PublishedPolicy` 必须带 `policyVersion`；
- `NativeHostSnapshot` 只来自 DSH 原生 provider/model 校验，不由 router 猜能力；
- `RouteDecision` 是 immutable，包含 `profileId`、`candidateIndex`、`candidateIdentity`、source/provider/model、reasoning effort 和 policy fingerprint；
- 同一输入快照产生同一 decision fingerprint；
- candidate exhaustion、invalid policy、ambiguous classification 是显式失败，不静默越权；
- 该模块不写 header、不触发 retry、不发日志，副作用留在 orchestration module。

**深度来源**：调用方不再重复理解 first-match、source priority、paid/manual/emergency 规则、native validation 和 cooldown 过滤；这些行为集中在 `RoutePlanner` implementation 中。当前 public safety 规则可作为不变量继续保留：[`README.md#L26-L35`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L26-L35)。

### 4.2 `TurnRouteCoordinator`：成为 request/fallback 的单一写入者

两个插件同时监听 DSH 生命周期时，最危险的不是类型重复，而是对同一 request 或 retry budget 的竞争。quota-router 应明确自己是路由 header、request model override、fallback retry action 的**唯一写入者**；economizer 不应触碰这些对象。

建议的 interface：

```ts
type TurnRouteCoordinator = {
  beginTurn(input: TurnInput): Promise<TurnRouteHandle>
  onRequestError(handle: TurnRouteHandle, error: unknown): RecoveryAction
  onRequestCompleted(handle: TurnRouteHandle, usage?: UsageFacts): void
  closeTurn(handle: TurnRouteHandle): void
}
```

`TurnRouteHandle` 隐藏以下 implementation 细节：

- 当前 profile + candidate identity；
- native validation generation/abort guard；
- transient failure counter 与 cooldown；
- 同轮是否已切换、是否允许 DSH retry；
- usage attribution 到 source tier 的映射。

这会把当前 `agent/pre-step`、`agent/request`、错误 hook 和 `session/event` 之间的隐式关联收束到一个 seam。现有代码已经按 turn 保存 profile/candidate identity 并在失败时恢复，目标是把这一正确性约束从 hook 之间的共享 map 提升为一个显式的 deep module：[`src/index.ts#L311-L451`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc)、[`src/types.ts#L90-L138`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc)。

**组合规则**：如果 economizer 的 `agent/pre-step` 改变了消息尾部或注入状态，router 只读取进入 turn 的结构化输入，不读取或解析 economizer 注入的文本；如果 router 不能得到稳定的用户输入或 native route snapshot，则保留 DSH 原路径，不自行猜测。

### 4.3 `RouteReceiptWriter`：用幂等 receipt 取代散落的统计副作用

`dsh-economizer` 用待处理队列和内容检查避免 compaction 重注重复；quota-router 应吸收同样的幂等思想，但应用到 route receipt，而不是注入消息。当前 ledger 记录 selection、fallback/cooldown 和按 tier 聚合 token：[`src/ledger.ts#L3-L56`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/ledger.ts#L3-L56)。

建议的 interface：

```ts
type RouteReceiptWriter = {
  append(receipt: RouteReceipt): void
  snapshot(filter?: ReceiptFilter): RouteReceiptSnapshot
  fingerprint(): string
}
```

`RouteReceipt` 至少包含：

```ts
type RouteReceipt = {
  eventId: string
  eventType: 'selected' | 'retried' | 'fallback' | 'cooldown' | 'completed' | 'failed'
  sessionId?: string
  agentId?: string
  turnId?: string
  taskId?: string
  subtaskId?: string
  policyVersion: string
  routeDecisionFingerprint: string
  candidateIdentity: string
  occurredAt: string
  usage?: UsageFacts
  outcome?: 'accepted' | 'quality-failed' | 'needs-replan'
}
```

`append` 必须以 `eventId` 幂等：同一事件重放不重复增加计数；receipt 不含 prompt 全文。这样可以：

- 兼容当前 bounded in-memory ledger；
- 未来通过 Adapter 写入 dsh-agent-suite 的 durable ledger，而不让 router 直接依赖它；
- 在 session resume、compaction 或 hook 重入后进行回放验证；
- 将 context metrics 与 route metrics 通过 `sessionId/agentId/turnId` 离线 join，而不是共享可变 map。

### 4.4 `ContextCostObserver`：吸收 economizer 的指标纪律，不越权改路由

这是本升级最重要的新增 seam。它只观察 context visibility 事实：

```ts
type ContextCostObserver = {
  observe(facts: ContextFacts): void
  snapshot(scope: ObservationScope): ContextCostSnapshot
}
```

`ContextFacts` 可包括：

- `toolsFingerprintBefore` / `toolsFingerprintAfter`；
- resident tool count、deferred stub count、MCP group count；
- loaded tool count、loaded skill count；
- compaction/re-injection count；
- 可从 DSH usage event 得到的 input/cache-read/cache-write token；
- `sessionId/agentId/turnId` 与 route decision fingerprint。

它的 interface 不包含 `chooseModel()`、`mutateHeader()` 或 `retry()`。因此即使 observer 失败，路由不受影响；即使 economizer 未安装，observer 也能返回“未提供 context facts”，不伪造零成本。

**指标语义必须分层：**

```text
context_cost       = schema / prompt / cache 观察
route_cost         = source / model / input-output-reasoning token
outcome_cost       = accepted / quality-failed / needs-replan 与返工
```

economizer 的实验只报告作者环境的 schema token 和 cache 稳定性测量，不是所有部署的节省保证：[`dsh-economizer/README.md#L22-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L22-L30)、[`dsh-economizer/docs/experiments.md#L5-L19`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/experiments.md#L5-L19)。因此 `ContextCostObserver` 第一阶段只做测量和关联；不把 `toolsFingerprint` 或 schema token 直接塞进候选排序。

## 5. 数据流

### 5.1 组合运行时数据流

```text
DSH provider/model registry ───────┐
                                   ▼
                         NativeHostSnapshot
                                   │
Policy settings ──▶ PublishedPolicy ──▶ RoutePlanner
                                               │
User turn ──▶ TurnRouteCoordinator ──▶ immutable RouteDecision
                                               │
                                               ▼
                         DSH request/header/model override
                                               │
                 ┌─────────────────────────────┴─────────────────────────────┐
                 │                                                           │
          DSH request execution                                      dsh-economizer
                 │                                                           │
      error ─────┴────▶ coordinator recovery                         stable tools prefix
      usage ──────────▶ RouteReceiptWriter                            deferred discovery/load
                 │                                                           │
                 └─────────────────────────────┬─────────────────────────────┘
                                               ▼
                                ContextCostObserver + receipts
                                               │
                                               ▼
                                 offline join / evaluation only
```

### 5.2 明确的数据流不变量

1. **模型选择单向流动**：`request → policy + host snapshot + health → decision → DSH request`。context cost 事实不能在同一 turn 反向改变已锁定的 decision。
2. **工具发现单向流动**：`registry → economizer index → model-visible search/load → agent injection`。quota-router 不读取工具 schema，也不把 route status 当作模型能力。
3. **失败归属单一**：模型/provider request failure 由 quota-router 的 coordinator 分类；economizer 内部 assemble/injection failure 由 economizer fail-open 处理；observer failure 只记录 diagnostics。
4. **账本只收事实**：route receipt 与 context receipt 以稳定 IDs 关联，不互相写入内部状态。
5. **结果质量向上流动**：accepted/quality-failed/needs-replan 由上层验收器产生；router 只接受关联结果，不据此在当前 subtask 内偷偷换模型。当前 task-aware 方案也明确质量失败属于上层：[`docs/task-aware-routing-plan.md#L53-L65`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/docs/task-aware-routing-plan.md#L53-L65)。

## 6. 状态模型与生命周期

### 6.1 状态所有权

| 状态 | 所有者 | key | 生命周期 | 可共享形式 |
| --- | --- | --- | --- | --- |
| 工具/技能 index | economizer | agent scope / registry revision | registry change 至 session 结束，受其 LRU 管理 | `toolsFingerprint`、loaded counts |
| turn route | quota-router | agent + turn | turn 内，结束后只保留 receipt | `routeDecisionFingerprint` |
| cooldown/transient | quota-router | candidate identity | cooldown 到期或 live policy generation 变化 | cooldown snapshot |
| subtask lease | quota-router/上层调用方 | task + subtask + contract hash | active lease 生命周期 | lease/contract identity |
| route ledger | quota-router 或外部 durable adapter | eventId + session IDs | bounded 或 durable，由 adapter 决定 | receipt snapshot |
| context metrics | observer/外部 ledger | session + turn | observation retention policy | immutable context receipt |

目前 economizer 的 loaded state 按 agent id 保存并使用约 128 agent LRU，quota-router 则有 agent runtime、turn map 和 bounded ledger；两者生命周期并不相同，不能用同一个 map 替代：[`dsh-economizer/src/deferred-load.mjs#L104-L129`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/src/deferred-load.mjs#L104-L129)、[`src/index.ts#L163-L187`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L163-L187)。

### 6.2 状态机

```text
                    ┌──────────────┐
       beginTurn ─▶│ planned      │
                    └──────┬───────┘
                           │ apply once
                           ▼
                    ┌──────────────┐
                    │ active       │◀──── retry same candidate
                    └───┬─────┬────┘
       stable failure  │     │ completed
       / threshold     │     ▼
                    ┌──▼───────────┐   ┌──────────────┐
                    │ fallbackable │──▶│ completed    │
                    └──┬───────────┘   └──────────────┘
                       │ no candidate
                       ▼
                ┌────────────────────┐
                │ original error /   │
                │ manual intervention│
                └────────────────────┘
```

- economizer 的 `tool_load`、skill load 或 compaction 不改变 `active` route candidate；
- fallback 只能 forward-only；
- `RouteReceiptWriter` 对每个状态转移只接受一个确定 eventId；
- subtask lease 在 contract hash 改变时不能复用；
- live settings 只影响新 turn/新 lease，既有 active turn 的 identity 不被重写。当前 SubtaskRouter 已有“active lease 冻结”的目标和测试方向：[`src/subtask.ts#L241-L243`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/subtask.ts#L241-L243)、[`tests/subtask.spec.ts#L249-L262`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/tests/subtask.spec.ts#L249-L262)。

## 7. 与 dsh-economizer 的组合规则

### 7.1 安装规则

组合文档必须明确：

- economizer 的 preset 与 global bundle 二选一；第一方项目明确两者同时启用会重复注册发现工具：[`dsh-economizer/README.md#L32-L54`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/README.md#L32-L54)、[`dsh-economizer/cordis.patch.yml#L1-L13`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/cordis.patch.yml#L1-L13)；
- quota-router 只安装一次；
- economizer 与 `dsh-tool-skill` 的已知双注册冲突需按其第一方说明处理，但不能把该冲突误标成 quota-router 冲突：[`dsh-economizer/docs/architecture.md#L84-L89`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/docs/architecture.md#L84-L89)；
- 组合 profile 应显式标记 `compositionMode`，方便诊断和 acceptance，不改变正常 route policy。

### 7.2 Hook 规则

推荐目标顺序不是依赖某个未经验证的 Cordis“最后写入者”，而是验证行为不变量：

1. `system-prompt/assemble`：economizer 只负责工具/技能可见性；quota-router 不修改此结果。
2. `agent/pre-step`：两者都可读取输入，但各自只写自己的对象；router 只写 route decision/header，economizer 只维护其 loaded/index 状态。
3. request model override：quota-router 是唯一 owner；economizer 不写 provider/model/reasoning。
4. request error：quota-router 是唯一 owner；economizer 不消费同一失败来触发 fallback。
5. `session/event`：两者都可观察，但 event consumers 必须以不同 event namespace/ID 幂等；任何一方都不得假设另一方已经先执行。
6. compaction：economizer 可以重注其已加载 schema/技能；quota-router 只保持 decision/receipt identity，不改 history。

### 7.3 `quota_router_status` 的可见性

当前 `quota_router_status` 是只读 runtime tool，配置 UI 也明确实时健康/usage 在 host-side 查看：[`src/index.ts#L463-L482`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/index.ts#L463-L482)、[`README.md#L37-L46`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L37-L46)。在 economizer 下，它可能不是 CORE，而是 name-only stub；这不是功能丢失，但会改变模型的发现路径。

设计决定：

- 第一阶段不强行把 status 工具加入 economizer 的 CORE；
- 为 status 工具提供稳定的 name、namespace、scope 和可搜索描述，使其能通过 `tool_search`/`tool_load` 正常发现；具体字段须以目标 DSH registry interface 为准，不假设未验证的 schema 扩展；
- 同时保留 host-side Settings/诊断路径，不能要求模型负责观测自身路由；
- 组合 acceptance 必须覆盖“status 未常驻 → search/load → 调用”的路径；若真实使用频率和故障排查成本证明需要常驻，再以配置化的 guaranteed/resident 选择评估，而不是硬编码进入 economizer。

## 8. 指标与可观测性方案

### 8.1 三层指标

| 层 | 指标例子 | 产生者 | 是否参与实时路由 |
| --- | --- | --- | --- |
| Context | tools fingerprint、schema token、loaded tools/skills、cache read/write、compaction reinjection | economizer / ContextCostObserver | 否 |
| Route | primary selection、retry、fallback、cooldown、route latency、source/model token | quota-router | 是（策略本身） |
| Outcome | accepted、quality-failed、needs-replan、返工次数 | 上层验收器 | 否，至少本阶段不参与当前 lease |

`dsh-economizer` 已有 recall/generalization/cache-stability/compaction/behavior 五类验证思路；quota-router 已有 route、ledger、subtask 和 AgentLoop 验收。升级应组合这些指标，但不能将两者拼成一个“省钱百分比”：[`dsh-economizer/tests/README.md#L1-L30`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/README.md#L1-L30)、[`docs/research/dsh-economizer-analysis.md#L136-L160`](./research/dsh-economizer-analysis.md#L136-L160)。

### 8.2 最小诊断事件

每个组合 turn 至少能关联以下事件：

```text
composition/observed
route/selected
route/retried
route/fallback
route/completed | route/failed
context/prefix-observed
context/tool-loaded
context/reinjected
outcome/linked (optional)
```

事件必须：

- 带 `eventId`、`sessionId`、`agentId`、`turnId`；
- route 事件带 `routeDecisionFingerprint` 和 `candidateIdentity`；
- context 事件带 `toolsFingerprint`（若 host 提供）；
- 不含 prompt 全文、凭据或完整 tool schema；
- 可重放而不重复计数；
- 允许任一 observer 缺席，不把缺席解释为零。

### 8.3 运行时故障的可解释性

当组合失败时，诊断输出必须区分：

```text
context visibility failure  → economizer / host composition
route validation failure   → DSH native catalog or quota-router policy
request failure            → DSH request + quota-router recovery
accounting failure         → ledger/observer only
```

特别禁止把 economizer 的 fail-open（完整工具暴露）当成 quota-router route validation 成功，也禁止把 quota-router fallback 成功当成 context token 节省成功。研究已将这两种失败明确视为不同层级：[`docs/research/dsh-economizer-analysis.md#L241-L251`](./research/dsh-economizer-analysis.md#L241-L251)。

## 9. 测试与验证策略

### 9.1 单模块门禁

**RoutePlanner / coordinator：**

- 同一 `PublishedPolicy + NativeHostSnapshot + HealthSnapshot` 的 decision fingerprint 稳定；
- source priority、profile first-match、同 priority 声明顺序、paid/manual/emergency 保护保持现有语义；
- 同一 turn fallback 使用原 profile/candidate identity，不以当前 header 反推；
- stable failure 立即前进，transient failure 先走 DSH retry，达到阈值后 cooldown；
- candidate exhaustion 保留原始错误；
- live settings 不改写 active turn/lease。

**RouteReceiptWriter：**

- 相同 eventId 重放不增加计数；
- 不同 candidate、turn、subtask 不发生串账；
- bounded eviction 不改变已完成 snapshot 的 fingerprint 规则；
- 无 prompt 全文和敏感字段。

**ContextCostObserver：**

- 缺少 economizer facts 时返回 unknown，而不是 0；
- 相同 context observation 重放不重复；
- tools fingerprint 只作为观测字段，不改变 route decision；
- observer 异常不阻断 request/fallback。

### 9.2 组合 fixture 门禁

新增固定 registry + 固定 route policy + economizer-like tool registry fixture，最少验证：

1. 组装前后 `tools` fingerprint 不变；
2. `tool_search`/`tool_load` 后仍可调用目标工具；
3. `quota_router_status` 通过发现/加载后可调用；
4. 同一轮稳定 quota failure 仍按 profile/candidate identity fallback；
5. transient failure 不被两个插件重复消费；
6. economizer 的 `agent/pre-step` 与 router 的 `agent/pre-step` 顺序改变时，仍满足各自写入所有权；
7. fallback 后下一轮 tool/skill visibility 仍有效；
8. compaction 后已加载内容只重注一次，route decision/receipt 不重复；
9. 子 agent scope 不把错误的 status/tool route 目录泄露到主 agent；
10. 任一 context observer/assemble 模拟失败时，route 原路径仍可用或保留原始错误。

其中 tools fingerprint、compaction 重注和 search recall 的门禁直接借鉴 economizer 的测试思想：[`dsh-economizer/tests/eval-cache-stable.mjs#L147-L221`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/eval-cache-stable.mjs#L147-L221)、[`dsh-economizer/tests/eval-search.mjs#L3-L20`](https://github.com/wings1848/dsh-economizer/blob/92e68b829997d2bb6a3deeb8e01541db1e8e5a94/tests/eval-search.mjs#L3-L20)。

### 9.3 真实 DSH acceptance

现有 `pnpm accept:router` 覆盖真实 AgentLoop 的 fallback 方向，但组合后的 hook ordering、deferred status tool 和 compaction 仍应单独增加可选 acceptance；当前 package scripts 和 acceptance 基线见 [`package.json#L34-L41`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/package.json#L34-L41)。

真实 acceptance 必须记录：

- DSH/Node/plugin 版本；
- economizer 安装形态（preset 或 bundle）；
- quota-router policy version；
- tools fingerprint 前后值；
- 每次 hook 的 observable outcome；
- route receipt sequence；
- 最终 request 使用的 provider/model；
- 是否发生 retry/fallback/compaction。

### 9.4 盲测与回归

吸收 economizer 的测试文化，而不是只复制测试文件：

- 对 profile matcher 的任何改变，加入兼容 fixture 和盲测 query，避免只优化已知关键词；
- 对 route policy 的任何改变，保留现有 source/profile regression；
- 对组合层的任何改变，重跑 cache-stability、hook ownership 和 fallback acceptance；
- 把“组合安装成功”与“模型最终行为正确”拆成两个门禁，避免单一绿灯掩盖另一层故障。

## 10. 兼容与迁移

### Phase 0：文档与组合探针（不改变运行时行为）

**目的：** 先证明两个插件能共存，再动 quota-router 内部结构。

交付：

- 本文的组合契约与安装说明；
- 一个可选 `composition probe`，只记录版本、plugin 注册、hook 行为和 tools fingerprint；
- 固定 DSH/Node/economizer/quota-router 版本矩阵；
- `quota_router_status` 发现/加载路径的人工和自动验收。

退出条件：没有重复注册；status tool 可被发现；route-only 场景行为与当前 baseline 一致。

### Phase 1：确定性 route snapshot 与 fingerprint

**目的：** 吸收 economizer 的稳定前缀思想，先把 router 自己的决策变得可复现。

交付：

- `PublishedPolicy`、`NativeHostSnapshot`、`RouteDecision` 的稳定序列化；
- `policyVersion`、`candidateIdentity`、`routeDecisionFingerprint`；
- 不改变现有配置格式；旧配置生成隐式版本并保持 first-match/forward-only 语义；
- 单测覆盖同输入同 fingerprint、live settings 新旧 turn 隔离。

退出条件：旧测试全绿；acceptance 的 route sequence 可被回放；任何 fingerprint 不一致都能定位到 policy/host/health 输入变化。

### Phase 2：拆出深模块 seam

**目的：** 让 hook handler 变薄，把候选展开、健康过滤、恢复状态和统计副作用集中到深模块 implementation。

交付顺序：

1. 先抽 `RoutePlanner`，替换内部调用，不改变外部接口；
2. 再抽 `TurnRouteCoordinator`，保留现有 `src/index.ts` hook 作为 Adapter；
3. 抽 `RouteReceiptWriter`，保留当前 in-memory ledger 作为第一个 Adapter；
4. 把所有副作用事件改为幂等 receipt；
5. 只在每一步完成回放测试后继续下一步。

退出条件：公开配置/API 不破坏；hook 文件只负责 DSH Adapter；模块测试通过 interface，不依赖真实全局 runtime。

### Phase 3：组合观测与可选外部 ledger Adapter

**目的：** 关联 context/route/outcome，而不耦合 dsh-economizer。

交付：

- `ContextCostObserver` 的 no-op 和 in-memory Adapter；
- stable tools fingerprint、loaded/reinjected facts 的可选消费；
- `RouteReceiptWriter` 的外部 durable ledger Adapter（若目标环境已有唯一 ledger owner）；
- status tool/UI 显示“route facts”“context facts”“outcome facts”三个分区，并标注 unknown 与 absent 的区别。

退出条件：没有重复账本；context observer 关闭时 route 行为和成本统计仍可用；外部 ledger 不成为 quota-router 的硬依赖。

### Phase 4：离线策略评估（可选）

**目的：** 在有足够 paired baseline 和 accepted outcome 后，评估 context signal 是否值得影响未来策略。

只允许离线执行：

```text
历史 route receipt + context receipt + outcome receipt
    → paired baseline / replay evaluation
    → 发布新的 policyVersion
    → 新 turn 使用新 policy
```

此阶段不允许运行时根据“本轮 schema token 少了”临时换模型。只有当 accepted rate、返工率、fallback recovery 和资源成本都有配对基线，才讨论新的静态 profile/source policy。

## 11. 兼容策略细节

### 11.1 旧调用方

- v0.1 source/profile 路由继续是默认 public behavior；
- 没有 `policyVersion` 的旧配置使用 canonicalized legacy version；
- 没有 task contract 的调用继续走 legacy turn route，不获得新的 subtask lease 保证；
- `quota_router_status` 的旧输出字段保持，新增 context/receipt 字段只允许向后兼容地追加；
- 不要求安装 economizer 才能使用 quota-router。

### 11.2 失败策略

- Context module 或 observer 失败：fail-open，继续 DSH 原路径和 quota-router 原路由；
- Native route validation 失败：不写入候选，按 quota-router 原有 policy failure 处理；
- 两侧 hook 顺序未知：以组合 acceptance 的实际 outcome 为准，不在代码中硬编码未经验证的顺序假设；
- status tool 不能被发现：host-side status 仍必须可用，并报告 discovery capability 缺失，而不是报告“无路由数据”。

### 11.3 配置与 UI

Settings UI 继续由 quota-router 拥有其 `quota-router` namespace 和 revision 乐观锁；economizer 的源码常量/preset/bundle 配置不复制进 quota-router。当前 UI 是配置预览，runtime health/usage 由 host-side status tool 提供，这个边界应保持：[`src/web.ts#L31-L153`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/src/web.ts#L31-L153)、[`README.md#L37-L46`](https://github.com/Liyuk/dsh-quota-router/blob/8cc981ccdc23b51d288f39b3bb5a2afbf0ce64cc/README.md#L37-L46)。

若未来需要组合设置，只增加一个“兼容性诊断/观察”页面或 read-only panel，不让 quota-router UI 编辑 economizer 的安装和内部常量，避免形成浅而宽的跨模块设置接口。

## 12. 主要风险与决策门

| 风险 | 早期信号 | 决策门 |
| --- | --- | --- |
| hook 顺序改变 request 最终 model | route decision 与 DSH request model 不一致 | 组合 acceptance 未通过则不进入 Phase 2 |
| status tool 延迟导致诊断不可达 | 模型直接调用失败/无工具名 | 保留 host-side status；再决定 guaranteed/resident |
| subagent scope 泄露工具或 route status | 主 agent 看到不属于自己的 catalog | scope fixture 未通过则不启用组合 preset |
| 两套 retry 竞争 | 一次失败产生两个 retry/fallback receipt | 只允许 coordinator 写 recovery action |
| ledger 双重记账 | route token 与 durable ledger totals 不一致 | 选定唯一 owner，其他都只做 Adapter |
| context metrics 被误解为 savings | schema token 下降但 accepted/返工恶化 | 无 paired outcome 就不发布节省结论 |
| live policy 改写 active lease | 同一 subtask 中 model 改变 | lease/turn identity 回归失败即阻断发布 |
| Node/DSH 宿主不兼容 | bundle load 或 hook registration 失败 | 固定版本矩阵，未验证组合不列为支持配置 |

## 13. 最终建议

推荐采用以下产品形态：

```text
默认：dsh-quota-router 单独工作，行为与 v0.1 兼容
可选：dsh-economizer + dsh-quota-router 组合工作
      ├─ economizer：上下文可见性和稳定 tools 前缀
      ├─ quota-router：模型/来源候选链和失败恢复
      └─ observer：通过稳定 IDs 关联 context / route / outcome
```

最值得吸收的不是另一个“更聪明的 matcher”，而是四个工程习惯：

1. **固定且可指纹化的运行时前缀/快照**：让变化可见、可回放；
2. **小 interface、深 implementation**：把候选解析、状态机和记账从 DSH hooks 中收束起来；
3. **幂等恢复**：compaction、session resume、hook 重入和事件重放都不产生重复状态；
4. **离线行为门禁**：把 recall、cache stability、hook ownership、fallback recovery 和 outcome 组合起来验证。

这样升级后，quota-router 获得 economizer 的可组合性和验证能力，同时不牺牲当前最重要的职责边界：provider/credential 仍归 DSH，工具/技能可见性仍归 economizer，任务质量仍归上层验收器，模型来源路由仍由 quota-router 单一负责。
