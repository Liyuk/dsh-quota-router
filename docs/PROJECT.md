# Quota Router：给 DSH 一条可解释的多源模型 fallback 链

> `@liyuk/dsh-quota-router` 是 DeepSeek Harness（DSH）的一个**纯策略插件**：它不注册 provider、不保存凭据、不猜模型能力，只在 DSH 已经知道的路由里做一件事——**为每个任务选出一条有序、可解释、可审计的候选链，并在失败时沿链有界前进**。
>
> npm：<https://www.npmjs.com/package/@liyuk/dsh-quota-router> · 仓库：<https://github.com/Liyuk/dsh-quota-router> · 许可证 MIT

## 一、要解决的问题

用过多个模型来源（订阅、免费共享池、付费 API）的人都遇到过这些情况：

- 订阅额度用完，回合直接报错，需要手工切换 provider 重问一次；
- 为了"保险"把默认模型设成最贵的，简单翻译也在烧付费 token；
- 限流抖动时反复重试同一个坏路由，或者反过来，一次超时就慌忙切到付费源；
- 出问题后说不清"这一轮到底用了哪个模型、为什么"。

根因是两个本该分开的问题被搅在一起了：

1. **先用哪个来源？**——这是全局的成本/风险排序问题（订阅 → 免费 → 付费）。
2. **到了这个来源，这个任务该用哪个模型？**——这是按任务质量分层的问题（简单任务用 mini，硬核编码用 terra）。

大多数"全局默认模型 + 一条全局 fallback"的方案只能回答其中一个。Quota Router 的核心思想就是把这两个维度**正交化**。

## 二、核心思想：来源优先级 × 任务模型分解

![架构图](./assets/architecture.svg)

配置里只有两个核心概念：

```yaml
sources:            # 问题 1：全局来源顺序（priority 越小越先试）
  - { id: opencode-go, provider: opencode-go, tier: subscription, priority: 1 }
  - { id: token-share, provider: token-share, tier: free,         priority: 2 }
  - { id: starchasing, provider: starchasing, tier: paid,         priority: 3 }

profiles:           # 问题 2：每个任务在每个来源用什么模型
  - id: coding
    keywords: ["写代码", "修复", "bug", "fix"]
    modelBySource: { opencode-go: mimo-v2.5, token-share: gpt-5.6-luna }
  - id: hard-coding
    keywords: ["死锁", "并发", "deadlock", "concurrency"]
    modelBySource: { opencode-go: mimo-v2.5, token-share: gpt-5.6-terra }
```

运行时把两者叉乘展开成每个任务自己的候选链：

```text
用户消息 ──▶ first-match 命中 profile
             ├─ coding:      opencode-go/mimo-v2.5 → token-share/gpt-5.6-luna
             └─ hard-coding: opencode-go/mimo-v2.5 → token-share/gpt-5.6-terra
```

注意 `coding` 和 `hard-coding` **故意共享同一个便宜 primary**。如果路由器只记住"当前 provider/model"，这两个任务在选中 `opencode-go/mimo-v2.5` 之后就无法区分了；Quota Router 为每个 DSH 回合保存 `profileId + candidateIndex` 决策身份，所以配额失败时，普通编码降级到 Luna，硬核编码降级到更强的 Terra——**同一个起点，各自走向各自设计好的第二跳**。这是整个设计里最关键的一个细节。

## 三、失败时发生什么

![fallback 决策流程](./assets/fallback-flow.svg)

失败分类是保守的，且两类失败待遇不同：

| 失败类型 | 例子 | 行为 |
| --- | --- | --- |
| **稳定失败** | QUOTA、余额不足、401/403 | 立即前进到下一健康候选，并要求 DSH **同轮重试**——配额不会自己恢复，重试是浪费 |
| **瞬态失败** | 429、5xx、超时、传输中断 | 先交给 DSH 正常重试；同一路由累计达到阈值（默认 2）才进入 60s cooldown 并前进 |
| **其他** | 上下文超限等 | 不动。这不是换模型能解决的问题 |

四条硬规则保证行为可预测：

1. **forward-only**：候选只前进不回头，不会在两个坏路由之间震荡；
2. **绝不越权**：`paid` 来源默认被跳过，除非显式 `allowPaidFallback: true`；`manual`/`emergency` 永远不自动选择；候选耗尽时保留 DSH 原始错误，绝不静默用未授权来源"救场"；
3. **先校验后写入**：每个候选都要先通过 DSH 原生 provider/model 目录校验，没通过校验的路由不会写进请求头；
4. **可审计**：每次选择、fallback、cooldown、用量都记录在内存 ledger 里，`quota_router_status` 工具随时可查。

## 四、Settings 页面效果

插件带一个 DSH Web 设置页（Settings → Quota Router），所有策略可视化编辑。实际页面分三层：

- **首屏摘要**：当前每个任务展开后的候选链投影，每一跳标注 `自动` / `跳过` 徽章。比如一个真实配置会显示 `coding` 任务：`deepseek/deepseek-chat (high)`（priority 1 · free · 自动候选）→ `openai/gpt-4.1 (medium)`（priority 2 · paid · **付费保护未开启**）——付费保护未开启时，付费跳会明确显示为跳过而不是被隐藏，你能看见"如果我打开开关会发生什么"。
- **编辑弹层**：来源可拖动排序（↑↓ 自动重排 priority）、provider 从本地 DSH 目录下拉选择、模型输入框带目录补全；重复 ID、缺关键词、引用不存在的来源等错误会在保存前列出并禁用保存按钮。
- **职责三分栏**：页面顶部明确"你配置什么（优先级/关键词/映射/阈值）、插件保证什么（first-match/forward-only/cooldown）、DSH 管理什么（provider/凭据/目录）"——边界写在 UI 上，避免误解这是一个凭据管理器。

配置通过 revision 乐观锁写回 DSH Settings，保存后路由器实时重新校验候选，无需重启。

## 五、进阶：task-aware 子任务路由层（v0.2+）

在关键词路由之上，包里还有一个面向 Agent/Planner 场景的显式路由层（`SubtaskRouter`，独立导出，不影响 v0.1 行为）。核心对象是**子任务模型租约**：

![lease 状态机](./assets/lease-state-machine.svg)

上层把已经拆好的 subtask 连同结构化元数据交给 router：

```ts
import { SubtaskRouter } from '@liyuk/dsh-quota-router'

const router = new SubtaskRouter({ policies })
const result = router.route({
  taskId: 'T1', subtaskId: 'S3',
  contractVersion: 'v1', contractHash: 'sha256-…',   // 契约身份
  taskClass: 'coding', complexity: 'high', precision: 'high',
  allowedModels: ['opencode-go/mimo-v2.5', 'token-share/gpt-5.6-terra'],
})
// result.lease.selectedModel === 'opencode-go/mimo-v2.5'
// 后续 turn 重复 route() → 幂等返回同一 lease，模型在 subtask 内保持稳定
```

设计要点（完整方案见 [task-aware-routing-plan.md](./task-aware-routing-plan.md)）：

- **显式分类优先于关键词猜测**：`taskClass/complexity/precision` 由上层声明，router 不在每轮重新猜任务类型，也不内嵌 LLM 分类器；
- **契约稳定**：同一 `taskId+subtaskId+contractHash` 幂等；契约变了返回 `lease-contract-mismatch` 而不是悄悄改写旧租约；
- **权限收紧而非放大**：`allowedModels` 交集为空返回 `no-compatible-model`；`preferredModel` 越出允许集返回 `preferred-model-not-allowed`；
- **critical 不降级**：关键任务允许同能力故障转移，但候选耗尽返回 `manual-intervention-required`，绝不自动降到便宜模型；
- **质量失败不换模型**：语义质量问题交上层验收器决定 review/repair/replan，router 只处理基础设施失败；
- **可回放遥测**：`route-requested/selected/retried/fallback/completed/failed/outcome-linked` 事件流 + 计数器，默认不记录 prompt 全文。

一句话定位：**已拆分子任务的能力约束模型路由器**——它不做 Planner，只保护"一次可解释的模型选择在 subtask 内的连续性"。

## 六、收益：怎么衡量"省了钱"

诚实的口径很重要。"选择了便宜模型"不等于"产生了收益"——如果便宜模型带来更多返工，总成本反而上升。所以统计分两层：

**router 直接可审计的：**

- 便宜 primary 的使用比例（`primary_selections` / 各 tier 用量）；
- primary 直接完成比例（`primary_successes`）；
- fallback 是否真正恢复（`fallback_recovery_count / fallback_count`）；
- 各 tier 的 token 用量（ledger 按 tier 聚合 input/output/cache/reasoning token）。

**需要上层回传的**：`RouteOutcome`（accepted / quality-failed / needs-replan）关联到 lease 之后，才能算 accepted 率、返工率，以及只有存在配对 baseline 时才估算的净节省：

```text
saving = baseline_resource_for_accepted_subtasks
       - router_resource_for_accepted_subtasks
```

实践中的典型效果：把订阅源放在 priority 1、免费池放 2、付费源放 3 且默认关闭付费 fallback 后，日常流量几乎全部落在前两跳，付费源只在你**显式打开开关**后才参与兜底——支出是一个明确的策略决定，而不是一次故障的副作用。

## 七、安全模型与边界

| 区域 | 归属 |
| --- | --- |
| 来源顺序、任务映射、阈值、冷却 | 你（配置） |
| first-match、forward-only、cooldown 算法 | 插件（固定实现） |
| provider 注册、凭据、模型目录、adapter retry | DSH（router 从不触碰） |

`tier` 只是你的成本/用途标签，不查价格、不查余额、不改变排序。插件不伪造消息、不注入事件、不修改上下文压缩。

## 八、快速开始

```bash
npm install @liyuk/dsh-quota-router
```

（npm 上已发布 `v0.1.3`，包内含 `lib` 产物、`src` 源码、全部文档与示例配置。）

在 DSH 配置的 `quota-router` 命名空间下放入策略（完整示例见 [examples/quota-router.example.yaml](../examples/quota-router.example.yaml)），或直接打开 Settings → Quota Router 可视化编辑。运行期用 `quota_router_status` 工具查看决策、cooldown 与用量。

开发验证：`pnpm test`（44 项单测/集成）· `pnpm accept:router`（真实 DSH AgentLoop 验收：同轮 QUOTA fallback + profile 专属链）· `pnpm check` · `pnpm build`。

---

*相关文档：[配置参考](./configuration.md) · [多源策略指南](./strategy.md) · [task-aware 路由方案](./task-aware-routing-plan.md)*
