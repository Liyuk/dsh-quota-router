# dsh-quota-router v0.2.0 验收报告

> 验收日期：2026-08-21
> 基线提交：`8cc981c`
> 验收范围：DSH rc.8 迁移、稳定 fingerprint、bounded idempotent receipt、SubtaskRouter runtime validation、Web/client seam、economizer-like 组合契约 fixture、公开示例场景、真实 DSH AgentLoop（fake adapters）。

## 1. 结论

**本地可执行门禁全部通过。**

- DSH 直接 peer/dev dependencies 已由 `0.1.0-rc.6` 升级为 `0.1.0-rc.8`。
- 包版本升级为 `0.2.0`，避免覆盖已经发布的 `0.1.3`。
- 68 项本地测试通过；默认跳过的真实 AgentLoop acceptance 通过。
- TypeScript host/client 检查、生产构建、npm dry pack、diff whitespace 检查通过。
- `/run` 的 package-boundary smoke 通过。
- `/code-review` 发现的高置信问题已修复并重新跑完全部门禁。
- 没有真实 DSH Web + dsh-economizer host，因此真实组合部署标记为 **BLOCKED — environment unavailable**，不冒充通过。

## 2. 已实现

### 2.1 DSH rc.8

- `package.json` 与 `pnpm-lock.yaml` 切换到 DSH `0.1.0-rc.8`。
- 已验证安装版本：`dsh-agent`、`dsh-agent-loop`、`dsh-session` 均为 `0.1.0-rc.8`。
- 现有 hook、session event、model selection、Web/client 编译和 AgentLoop 行为在 rc.8 下通过。

### 2.2 稳定 fingerprint

新增 `src/fingerprint.ts`：

- canonical JSON：object key 稳定排序、array 保留顺序、显式表示 `undefined`；
- SHA-256 fingerprint；
- route fingerprint 包含 policy fingerprint、profile/candidate identity、provider/model/effort、source tier、validation generation 和 route health facts；
- 不读取 prompt、凭据或完整 tool schema；
- 从包根和 `@liyuk/dsh-quota-router/fingerprint` 子路径导出。

### 2.3 Receipt 与 Ledger

- 新增公开 `RouteReceipt`/`RouteReceiptSnapshot`/`RouteReceiptType`。
- receipt 包含 `eventType`、`policyVersion`、`policyFingerprint`、`occurredAt`、session/agent/turn、candidate identity 和 route fingerprint。
- event key 使用结构化 SHA-256，不使用可能冲突的冒号拼接。
- 去重签名排除时间字段；同 event ID 在不同时间重放仍是 duplicate，不是假 conflict。
- agent identity 纳入 event key，避免同 session 多 agent 合并。
- legacy entries 只在 receipt 首次 append 时增加。
- 覆盖 selected、retried、cooldown、fallback、completed、failed 生命周期。
- usage 通过 `session.id + event.seq` 去重；降低 ledger limit 时同步缩小 usage 去重窗口。
- 明确只保证 bounded in-memory retention window 内的幂等；未声称跨进程 exactly-once。

### 2.4 SubtaskRouter

- 对 runtime 传入的 `taskClass`、`complexity`、`precision`、`classificationConfidence`、`uncertaintyPolicy`、`fallbackMode` 增加验证。
- active lease 复用同时要求 `contractVersion` 和 `contractHash` 一致。
- fallback 后清理旧模型 transient failure counter，避免计数泄露到下一模型。
- 现有 contract、allowed/preferred、critical failover、outcome、telemetry 和 live policy freeze 回归通过。

### 2.5 Web/client 与组合测试

- Web backend 覆盖 GET snapshot、安全 headers、same-origin、JSON-only、有效 revision 保存。
- Client settings 覆盖 defaults、source priority projection、paid/manual safety、配置错误。
- economizer-like fixture 覆盖 name-only deferred status、tool-name prefix fingerprint、observer fail-open 和 compaction-like non-interference。
- fixture 是本地 ownership-contract 模拟，不宣称真实 economizer 兼容已验证。

## 3. 验收命令

| Gate | 命令 | 结果 |
| --- | --- | --- |
| TypeScript | `pnpm run check` | PASS |
| 本地测试 | `pnpm test` | PASS：68 passed，1 skipped |
| AgentLoop | `pnpm run accept:router` | PASS：1 passed |
| 构建 | `pnpm run build` | PASS |
| 包内容 | `pnpm pack --dry-run` | PASS：`@liyuk/dsh-quota-router@0.2.0` |
| Diff hygiene | `git diff --check` | PASS |
| Package smoke | 从 `lib/index.js` 调用 `resolveConfig`/fingerprint | PASS |
| 子路径 export | import `@liyuk/dsh-quota-router/fingerprint` | PASS |

## 4. 场景验收

| 场景 | 结果 | 证据层级 |
| --- | --- | --- |
| 无 profile 命中保留 DSH 路由 | PASS | mock DSH integration |
| coding 初始 primary | PASS | integration + example scenarios |
| hard-coding 共享 primary | PASS | integration + AgentLoop |
| coding QUOTA → Luna | PASS | rc.8 real AgentLoop + fake adapters |
| hard-coding QUOTA → Terra | PASS | rc.8 real AgentLoop + fake adapters |
| 单次 transient 不切源 | PASS | integration |
| 达阈值 cooldown + forward fallback | PASS | integration + receipt lifecycle |
| paid/manual/emergency 自动保护 | PASS | router/client/example scenarios |
| 候选耗尽保留原错误 | PASS | router/integration |
| native validation pending/unavailable | PASS | integration |
| interleaved turn identity | PASS | integration |
| subagent 首次 request selection | PASS | integration |
| usage event replay 不重复累计 | PASS | ledger/integration |
| route receipt replay | PASS | ledger tests |
| policy 改变产生不同 fingerprint | PASS | fingerprint tests |
| active subtask lease contract identity | PASS | SubtaskRouter tests |
| Web settings security/write | PASS | Web backend tests |
| documented coding/planning/writing/deep-thinking chains | PASS | example scenario tests |
| simulated deferred `quota_router_status` | PASS | composition fixture |
| observer failure不影响路由 | PASS | composition fixture |
| 真实 economizer + DSH Web | BLOCKED | 未提供组合 host |
| 真实 provider quota/billing | BLOCKED | provider/credentials 属于外部 DSH |
| 真实经济节省 | NOT CLAIMED | 无 paired billing/outcome baseline |

## 5. Code review 闭环

审查发现并修复：

1. route fingerprint 未包含完整 policy identity，host/health 为常量；
2. receipt schema 与生命周期不完整；
3. receipt timestamp 导致重放误判 conflict；
4. event ID 未包含 agent 且分隔符拼接存在碰撞；
5. receipt duplicate 仍会增加 legacy entry；
6. usage dedup keys 在 resize 时未同步收缩；
7. active subtask lease 未比较 contractVersion；
8. transient failure counter 可能跨 fallback model 泄露；
9. 已发布 `0.1.3` 不能承载 rc.8 breaking metadata；已升级为 `0.2.0`；
10. 设计文档状态仍写“未修改源码”；已更新为本轮实现状态。

所有修改后重新执行完整 gate，均通过。

## 6. 明确 deferred / blocked

本轮没有实现或声称完成：

- 完整 `RoutePlanner` / `TurnRouteCoordinator` 重构；
- durable cross-process receipt ledger；
- 真实 dsh-economizer bundle/preset 加载；
- 真实 `tool_search/tool_load/skill_load`；
- 真实 compaction reinjection/session resume；
- 真实 DSH Web 浏览器 UI smoke；
- 真实 provider quota、billing 或净节省。

这些需要外部 DSH Web profile、economizer 安装、compaction bundle、provider catalog/credentials 或生产回放数据。

## 7. 工作树说明

- 未执行 commit 或 push。
- `.playwright-cli/` 未修改、未清理。
- 新增研究、设计、验收文档保留在 `docs/`。
- 新增 `src/fingerprint.ts` 及对应 `lib` 构建产物已包含在 dry-pack 清单中。
