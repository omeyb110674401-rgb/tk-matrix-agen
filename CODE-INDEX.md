# TK矩阵项目 — 全量代码功能索引

> 生成时间：2026-06-10 | 文件总数：92 | 总行数：~28,000

---

## 交叉验证规则说明

| 标记 | 含义 |
|------|------|
| ✅ | 被其他模块正常引用 |
| ⚠️ | 未被任何外部文件 import/require，疑似死代码 |
| 🔄 | 通过动态 import() 延迟引用 |
| 🗑️ | 明确标注 @deprecated |
| 📝 TODO | 有未完成的 TODO/FIXME 标记 |

---

## 1. 根级文件

### src/index.ts (282行)
应用入口文件，启动自检 + Worker 挂载 + 面板启动。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `startupHealthCheck()` | MySQL/Redis/VMOS/队列/并发控制器连通性自检 | 仅内部 bootstrap() 调用 |
| `bootstrap()` | 主启动流程：自检 → 清理旧Job → 启动主控 → 面板 → 告警 | 文件末尾自执行 |

无外部导出（入口文件，由 node/PM2 直接执行）。

---

### src/config.ts (163行)
集中配置模块，所有环境变量统一管理 + 必填变量校验。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `config` | 聚合所有环境变量配置对象 | ✅ database, redis-client, queues, platform-adapter, device-lifecycle 等30+文件 |
| `CONTENT_MODE` | 内容模式 'video'\|'image_text' | ✅ master/pipeline.ts 读取 |
| `validate()` | 必填环境变量缺失时抛出异常 | ✅ index.ts 启动时检测 |

---

### src/test-panel.ts (2432行，173KB)
技术测试验收面板 — 独立端口3098，67条测试用例 + Ops API + 数据管理工具。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `startTestPanelServer(port)` | 启动测试面板HTTP服务器 | ✅ index.ts (bootstrap) |

包含大量动态 import()（通过 API 路由按需加载模块），是系统测试/调试入口。

📝 **TODO**: 67条用例中视频相关(47-54)标注"⏸️ 图文模式暂不触发"

---

## 2. src/types/

### src/types/script.ts (41行)
脚本变体类型定义。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ScriptVariant` | 脚本变体接口（skill + variantIndex + dedupWindowDays） | ✅ agents/script/script-generator.ts |
| `ANGLE_ROTATION` | 角度轮换指令常量数组（4条差异化指令） | ✅ agents/script/script-generator.ts |
| `getAngleInstruction(variantIndex)` | 根据索引返回角度指令文本 | ✅ agents/script/script-generator.ts |

---

## 3. src/config/

### src/config/device-properties.ts (374行)
设备属性管理 — 跨平台（VMOS模板 + ChinaC镜像）指纹生成。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DeviceTemplate` | 真机模板接口 | ✅ 仅内部使用 |
| `DeviceIdentity` | 设备身份接口 | ✅ agents/cloudphone/platform-adapter.ts |
| `DeviceFingerprint` | 设备指纹接口 | ✅ 仅内部使用 |
| `FingerprintConfig` | 指纹配置接口 | ✅ 仅内部使用 |
| `DeviceProperties` | 设备属性管理类 | ✅ agents/cloudphone/device-fresh.ts（通过 getDeviceProperties） |
| `getDeviceProperties()` | 单例获取 | ✅ device-fresh.ts |
| `generateDeviceFingerprints(count)` | 批量生成指纹 | ✅ device-fresh.ts |
| `UA_POOL` | User-Agent 池 | ⚠️ 仅内部使用 |
| `SCREEN_RESOLUTIONS` | 屏幕分辨率池 | ⚠️ 仅内部使用 |
| `CPU_POOL` | CPU核心数池 | ⚠️ 仅内部使用 |
| `MEMORY_POOL` | 内存大小池 | ⚠️ 仅内部使用 |
| `WebRTCMode` | WebRTC模式类型 | ⚠️ 仅导出，未被外部引用 |
| `tkDefaultFingerprint()` | 默认TK指纹配置 | ⚠️ 仅内部使用 |
| `toVMOSProps(_fp)` | 转换为VMOS属性格式 | ⚠️ 仅内部使用 |

🗑️ **@deprecated** 标记：`getDeviceIdentity()`, `getDeviceFingerprint()`, `getDeviceProperties()` 等旧导出（L317-L371）

---

## 4. src/lib/ — 核心库（13个文件）

### src/lib/logger.ts (202行)
Winston 结构化日志 + EPIPE 保护 + 防递归崩溃。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `logger` (default) | Winston 日志实例（EPIPE安全Console + 文件轮转10MB×10） | ✅ 几乎全部文件引用 |
| `logBehavior(data)` | 记录养号行为日志（category: behavior） | ⚠️ 未被外部引用 |
| `logAPI(service, method, durationMs, success, error?)` | 记录API调用 | ⚠️ 未被外部引用 |

---

### src/lib/database.ts (45行)
MySQL2 连接池封装。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `getPool()` | 获取/创建MySQL连接池（60连接，utf8mb4，+08:00时区） | ✅ ~40个文件引用 |
| `closePool()` | 关闭连接池 | ⚠️ 仅导出，未被调用 |
| `query<T>(sql, params?)` | 通用查询（execute封装） | ✅ 多个agent/profile模块使用 |

---

### src/lib/db-helpers.ts (41行)
数据库事务辅助工具。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `withTransaction<T>(fn)` | 事务包装器（begin → 执行 → commit/rollback） | ⚠️ 未被外部引用 |
| `withConnection<T>(fn)` | 连接包装器（getConnection → 执行 → release） | ⚠️ 未被外部引用 |

---

### src/lib/redis-client.ts (96行)
ioredis 客户端封装 + 版本检测。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `getRedisClient()` | 获取/创建Redis客户端（含重连策略） | ✅ index, queues, master/index, dashboard/index, login-phase-mutex, publish-phase-mutex |
| `getRedisVersion()` | 获取Redis版本信息 { version, major } | ✅ index, queues |
| `isBullMQCompatible()` | 检查Redis是否≥5.0 | ⚠️ 仅导出，未被调用（queues内部自己检查） |
| `closeRedis()` | 关闭Redis连接 | ⚠️ 仅导出，未被调用 |

---

### src/lib/queues.ts (278行)
BullMQ 任务队列封装（兼容 Redis 3.x 降级为内存队列）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `QUEUE_NAMES` | 队列名常量：NURTURE/PUBLISH/VERIFY/OUTREACH/SCRIPT/VIDEO/RISK/AVATAR | ✅ index, master/*, workers/*, services/publish/* |
| `TASK_PRIORITY` | 优先级常量：CRITICAL=0/HIGH=1/NORMAL=2/LOW=3 | ✅ index, master/*, services/publish/* |
| `getQueue(name)` | 异步获取/创建BullMQ队列（兼容性检测后建队） | ✅ index, account-importer |
| `getQueueSync(name)` | 同步版获取队列（仅已知可用时） | ⚠️ 仅导出，未被外部调用 |
| `addJob(queueName, jobId, data, priority?, opts?)` | 添加任务（含内存队列fallback + 养号45分钟超时） | ✅ index, master/*, dashboard/index, services/publish/* |
| `createWorker(queueName, processor, concurrency?)` | 创建Worker（含内存队列fallback） | ✅ workers/* |
| `checkQueueHealth()` | 检查队列可用性 | ✅ index.ts, test-panel.ts |
| `closeAllQueues()` | 关闭所有队列 | ⚠️ 仅导出，未被调用 |

---

### src/lib/llm-client.ts (548行)
通用 LLM 客户端 — OpenAI 兼容协议 + 多模型降级链。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `LLMCallRecord` | 调用记录接口 | ✅ 内部统计用 |
| `LLMStats` | 统计接口 | ✅ 内部统计用 |
| `getLLMStats()` | 获取全局LLM调用统计 | ✅ test-panel.ts, dashboard/index.ts |
| `resetLLMStats()` | 重置统计 | ⚠️ 仅导出，未被外部调用 |
| `LLMConfig` | LLM配置接口 | ✅ 广泛使用 |
| `ChatMessage` | 对话消息接口 | ✅ 广泛使用 |
| `LLM_PRESETS` | 预置配置：deepseek/grok/deepseekV4/grok3/grok3Mini/claudeOpus/gpt4oMini/gpt4oMiniBatch/qwen36/xiaomaClaude/xiaomaGpt4oMini/xiaomaGpt55 | ✅ commenter, username-generator, grok-client, script-generator, prompt-builder 等 |
| `pickBestAvailableModel()` | 按API Key优先级选择最佳模型 | ✅ LLMClient构造函数 |
| `listConfiguredModels()` | 列出已配置模型 | ✅ test-panel.ts, dashboard/index.ts |
| `LLMClient` | LLM客户端（chat/quickChat/chatJSON + 429重试） | ✅ commenter, profile-completer, username-generator, script-generator, grok-client, qa/pipeline等 |
| `getLLMClient(config?)` | 单例/新建LLMClient | ✅ profile-completer等 |
| `FallbackStep` | 降级步骤接口 | ✅ 内部使用 |
| `FallbackResult` | 降级结果接口 | ✅ 内部使用 |
| `FallbackLLMClient` | 带降级链的LLM客户端（支持429重试） | ✅ script-generator（generateWithRetry） |
| `getDefaultFallbackChain()` | 获取默认降级链 Claude → DeepSeek → GPT-4o-mini → Qwen | ⚠️ 仅导出，未被外部调用（script-generator 自己构建链） |

---

### src/lib/cost-logger.ts (123行)
外部API成本日志 — 写入 cost_logs 表 + 月度预算熔断。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CostEntry` | 成本条目接口 | ✅ 内部使用 |
| `logCost(entry)` | 写入成本日志 | ✅ randomizer.ts（通过 llm-client.ts recordCall 间接调用），script-generator.ts（可能间接） |
| `getMonthlyCost()` | 查询当月累计成本 | ✅ checkBudget 内部调用 |
| `getDailyCount(modelName)` | 查询当日某模型调用次数 | ✅ script-generator.ts（日限额检查） |
| `checkBudget()` | 月度预算熔断检查（≥80%=warn, ≥100%=block + 告警） | ⚠️ 仅导出，未被外部直接调用（TODO: 应接入 pipeline） |

---

### src/lib/alert-notifier.ts (97行)
告警通知器 — 钉钉/飞书 Webhook。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AlertPayload` | 告警载荷接口 | ✅ 内部使用 |
| `AlertNotifier` | 告警通知器（sendAlert/sendCaptchaAlert） | ✅ alert-engine.ts, popup-handler.ts, pipeline.ts, cost-logger.ts（动态import） |
| `getAlertNotifier()` | 单例获取 | ✅ alert-engine.ts, popup-handler.ts, pipeline.ts |

---

### src/lib/error-codes.ts (143行)
统一错误码体系 + AppError + 辅助函数。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ErrorCode` | 错误码枚举常量（SYS/PUB/DEV/ACC/GEN/IMG/TKH/NUR/OUT 9个域共30+码） | ✅ index, config, chinac-api, chinac-direct, device-manager, device-fresh, device-lifecycle, vmos-guards, publish-agent, video-agent, dashboard/* |
| `ErrorCodeType` | 错误码类型 | ✅ 类型标注用 |
| `AppError` | 结构化应用错误（code/target/recoverable/timestamp） | ✅ device-manager, vmos-guards, video-agent, dashboard/index |
| `publishError(code, msg, target?)` | 创建可恢复错误 | ⚠️ 仅导出，未被调用 |
| `fatalError(code, msg, target?)` | 创建致命错误 | ⚠️ 仅导出，未被调用 |
| `logAppError(err, context?)` | 结构化日志记录AppError | ⚠️ 仅导出，未被调用 |

---

### src/lib/operation-logger.ts (58行)
操作审计日志 — fire-and-forget 写入 operation_logs 表。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `OpLogEntry` | 日志条目接口 | ✅ 内部使用 |
| `opLog(source, action, target?, detail?, result?, durationMs?)` | 写入操作审计日志 | ✅ master/scheduler/cron-scheduler, device-lifecycle, ban-recovery/*, script-generator, dashboard/index |
| `getRecentOps(limit)` | 查询最近操作日志 | ⚠️ 仅导出，未被调用（dashboard 有自己实现的查询） |

---

### src/lib/media-dedup.ts (203行)
媒体去重 — SimHash + 感知哈希(pHash) 检测重复内容。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DedupResult` | 去重结果接口 | ✅ 内部使用 |
| `MediaDedup` | 媒体去重类（computeSimHash/hammingSimilarity/computeImageHash/checkDedup） | ✅ agents/script/script-generator.ts（通过 getMediaDedup） |
| `getMediaDedup()` | 单例获取 | ✅ script-generator.ts |

📝 **TODO**: `L5: 数据库迁移 — 确保 videos 表有 dedup_text_hash 和 dedup_image_hash 列`

---

### src/lib/password-vault.ts (109行)
AES-256-GCM 密码加密 — 可逆加密，兼容历史明文。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `encryptPassword(plaintext)` | 加密密码 -> `enc:v1:iv:tag:ciphertext` | ✅ scripts/migrate-encrypt-passwords.ts |
| `decryptPassword(stored)` | 解密密文 -> 明文（历史明文直接透传） | ✅ agents/session/login-automation.ts |
| `isEncrypted(stored)` | 判断是否已加密 | ✅ scripts/migrate-encrypt-passwords.ts |

---

### src/lib/selector-loader.ts (118行)
TikTok UI选择器集中管理 — 从 config/selectors.json 加载或使用内置默认值。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SelectorGroup` | 选择器组接口 | ✅ 内部使用 |
| `SelectorsConfig` | 选择器配置接口（fyp/search/profile/upload/comments/dm/follow/login） | ✅ 内部使用 |
| `getSelectors()` | 加载选择器配置 | ⚠️ 仅导出，未被外部引用 |
| `getSelector(section, key)` | 获取单个选择器 | ⚠️ 仅导出，未被外部引用 |
| `getSection(section)` | 获取选择器组 | ⚠️ 仅导出，未被外部引用 |
| `reloadSelectors()` | 重新加载选择器 | ⚠️ 仅导出，未被外部引用 |

⚠️ **整个模块未被外部引用** — 系统所有触控操作使用硬编码坐标（TK_COORDS），未使用选择器系统。

---

### src/lib/utils.ts (41行)
通用工具函数。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `sleep(ms)` | 延迟等待 Promise | ✅ 几乎所有模块 |
| `randInt(min, max)` | 随机整数 [min, max] | ✅ device-binder, randomizer 等 |
| `randFloat(min, max)` | 随机浮点数 [min, max) | ✅ randomizer |
| `randPick<T>(arr)` | 随机选取数组元素 | ✅ device-binder, ip-region-strategy 等 |
| `shuffle<T>(arr)` | 随机打乱数组（Fisher-Yates） | ⚠️ 仅导出，未被外部调用 |
| `randomDelay(minMs, maxMs)` | 带抖动的随机延迟 | ✅ randomizer |
| `formatDate(date)` | 格式化为 YYYY-MM-DD | ⚠️ 仅导出，未被外部调用 |
| `formatJakartaTime(date)` | 格式化为雅加达时区字符串 | ⚠️ 仅导出，未被外部调用 |

---

### src/lib/whatsapp-client.ts (129行)
WhatsApp Business API 客户端 — Critical 告警即时通知。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `WhatsAppConfig` | 配置接口 | ✅ 内部使用 |
| `WhatsAppMessage` | 消息接口 | ✅ 内部使用 |
| `WhatsAppClient` | WhatsApp客户端（sendText/sendTemplate/isReady） | ⚠️ 仅导出，未被外部引用 |
| `getWhatsAppClient()` | 单例获取 | ⚠️ 仅导出，未被外部引用 |

⚠️ **整个模块未被外部引用** — WhatsApp 告警通道已配置但未接入 alert-engine。

---

## 5. src/agents/ — 智能体模块

### 5.1 src/agents/master/ — 主控Agent

#### src/agents/master/index.ts (284行)
全局调度中心 — BullMQ 任务调度、心跳监控、Agent管理。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AgentId` | Agent ID 类型 | ✅ index.ts, reporter.ts |
| `AgentStatus` | Agent 状态类型 | ✅ index.ts, reporter.ts |
| `AgentHeartbeat` | 心跳接口 | ✅ reporter.ts |
| `MasterConfig` | 配置接口 | ✅ 内部使用 |
| `TaskPriority` | 任务优先级接口 | ✅ 内部使用 |
| `MasterTask` | 主控任务接口 | ✅ 内部使用 |
| `MasterAgent` | 主控Agent（EventEmitter子类）— start()/scheduleJob()/retryFailed() | ✅ index.ts (bootstrap) |
| `getMasterAgent()` | 单例获取 | ✅ index.ts, dashboard/index.ts |

---

#### src/agents/master/pipeline.ts (320行)
内容生产流水线编排器 — 统一协调 script → video → qa → publish 全流程。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PipelineStep` | 流程步骤类型 | ✅ services/publish/publish-scheduler.ts |
| `PipelineJob` | 流水线任务接口 | ✅ services/publish/publish-scheduler.ts |
| `PipelineOrchestrator` | 流水线编排器（生成→发布全流程协调） | ✅ master/index.ts（通过 getPipelineOrchestrator） |
| `getPipelineOrchestrator()` | 单例获取 | ✅ master/index.ts, services/publish/publish-scheduler.ts |

📝 **TODO**: `L33: 触发视频重新生成`, `L44: DB查询 + TikTok页面检测`

---

#### src/agents/master/reporter.ts (97行)
系统报告生成器 — 生产日报/周报。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SystemReport` | 系统报告接口 | ✅ 内部使用 |
| `Reporter` | 报告生成器 | ⚠️ 仅导出，未被外部实例化 |
| `Dashboard` | 仪表盘（聚合快照） | ⚠️ 仅导出，未被外部实例化 |

---

#### src/agents/master/scheduler/cron-scheduler.ts (382行)
Cron 定时调度器 — node-cron 封装，支持动态 schedules 和开关。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CronSchedule` | Cron计划接口（id/enabled/cron/description/queueName/priority/nextRun） | ✅ 内部使用 |
| `CronScheduler` | Cron调度器（start/stop/enable/disable/getStatus/dispatch） | ✅ master/index.ts（通过 getCronScheduler） |
| `getCronScheduler()` | 单例获取 | ✅ master/index.ts, test-panel.ts |

---

#### src/agents/master/scheduler/task-expander.ts (263行)
任务扩展器 — 将 Cron 触发扩展为批量队列任务。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ExpandResult` | 扩展结果接口 | ✅ 内部使用 |
| `ExpandBatchResult` | 批量扩展结果接口 | ✅ 内部使用 |
| `TaskExpander` | 任务扩展器（expandNurture/expandPublish/upgradeStages） | ✅ cron-scheduler.ts, test-panel.ts（动态import） |
| `getTaskExpander()` | 单例获取 | ✅ cron-scheduler.ts |

---

### 5.2 src/agents/cloudphone/ — 云手机Agent（14个文件）

#### src/agents/cloudphone/index.ts (29行)
云手机模块统一导出（VMOS + ChinaC + 平台适配器 + 通用模块）。

---

#### src/agents/cloudphone/vmos-api.ts (1135行，最大单文件)
VMOS Pro 云手机 REST API 封装。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `VMOSConfig` | 配置接口 | ✅ 内部使用 |
| `VMOSResponse<T>` | API响应泛型 | ✅ 内部使用 |
| `DeviceInfo` | 设备信息接口 | ✅ device-manager, device-setup, device-fresh 等 |
| `SmartIPConfig` | 智能IP配置接口 | ✅ device-fresh 等 |
| `ProxyConfig` | 代理配置接口 | ✅ device-fresh |
| `ProxyBindResult` | 代理绑定结果 | ✅ 内部使用 |
| `AppInstallConfig` | 应用安装配置 | ✅ device-setup |
| `TKAutomationTask` | TK自动化任务接口 | ✅ 内部使用 |
| `SwipeDirection` | 滑动方向类型 | ✅ touch-automation |
| `SimulateTouchConfig` | 模拟点击配置 | ✅ 内部使用 |
| `SimulateSwipeConfig` | 模拟滑动配置 | ✅ 内部使用 |
| `ADBConnection` | ADB连接接口 | ✅ 内部使用 |
| `VMOSCloudAPI` | VMOS REST API 客户端（~40+方法） | ✅ index, device-binder, device-setup, device-fresh, device-manager, device-refresher, config/device-properties, media-uploader 等 |
| `getVMOSClient()` | 单例获取 | ✅ index, device-binder, device-setup, device-fresh, device-manager, device-refresher, config/device-properties |

🗑️ **@deprecated**: `simulateTouch`（L532）、`simulateSwipe`（L537）、旧 `getADBConnection` 签名（L609）
📝 **TODO**: `L661: 注册回调监听器`

---

#### src/agents/cloudphone/chinac-api.ts (663行)
星界链 ChinaC 管理 API — HTTPS REST + 签名认证。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ChinacConfig` | 配置接口 | ✅ 内部使用 |
| `ChinacResponse<T>` | API 响应泛型 | ✅ 内部使用 |
| `CloudPhone` | 云手机简要信息接口 | ✅ platform-adapter |
| `CloudPhoneDetail` | 云手机详情接口 | ✅ 内部使用 |
| `DirectAuth` | 直连认证信息接口 | ✅ chinac-direct, platform-adapter |
| `RegionInfo` | 区域信息接口 | ✅ 内部使用 |
| `ProxyArea` | 代理区域接口 | ✅ 内部使用 |
| `ChinacApi` | ChinaC REST API 客户端（listDevices/getDeviceTaskStatus/startApp/execShellFast 等20+方法） | ✅ chinac-direct, platform-adapter, device-fresh, device-lifecycle 等 |
| `getChinacClient()` | 单例获取 | ✅ chinac-direct, platform-adapter, device-fresh, device-lifecycle, recovery 等 |

---

#### src/agents/cloudphone/chinac-direct.ts (442行)
ChinaC 直连 API — 设备直连通信（ADB Shell/截图/文件操作）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DirectResponse` | 直连响应接口 | ✅ 内部使用 |
| `LocationInfo` | GPS定位信息接口 | ✅ 内部使用 |
| `ChinacDirectApi` | 直连API客户端（execShell/execShellFast/screenshot/uploadFile/checkAppInstalled 等18+方法） | ✅ shell-executor, platform-adapter |
| `getChinacDirectClient()` | 单例获取 | ✅ shell-executor |

---

#### src/agents/cloudphone/platform-adapter.ts (400行)
平台适配器 — 统一 VMOS/ChinaC API，对外透明。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PlatformType` | 平台类型 'vmos'\|'chinac' | ✅ index, device-fresh, device-lifecycle, config/device-properties 等 |
| `DeviceIdentity` | 设备身份接口 | ✅ 广泛使用 |
| `PlatformDevice` | 平台设备接口 | ✅ 内部使用 |
| `PlatformAdapter` | 平台适配器（自动检测 platform，统一 isDeviceOnline/listDevices/startApp/execShell/setProxy/randomSystemInform 等20+方法） | ✅ index, test-panel, device-lifecycle, login-automation, popup-handler, session-vault, publish-agent, touch-automation, media-uploader, recovery, login-detector 等 15+文件 |
| `getPlatformAdapter(platform?)` | 单例/指定平台获取 | ✅ 广泛使用 |

---

#### src/agents/cloudphone/device-manager.ts (353行)
设备池管理器 — 设备插槽 + CRUD。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CloudPhoneDevice` | 云手机设备接口 | ✅ media-uploader 等 |
| `DevicePoolSlot` | 设备池插槽接口 | ✅ 内部使用 |
| `DeviceManagerConfig` | 配置接口 | ✅ 内部使用 |
| `DeviceManager` | 设备管理器（查询/分配/释放插槽） | ✅ media-uploader（通过 getDeviceManager） |
| `getDeviceManager(config?)` | 单例/自定义获取 | ✅ media-uploader |

---

#### src/agents/cloudphone/device-lifecycle.ts (774行)
设备生命周期管理 — 发现→安装→预热→登录→在线 全流程。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `LifecycleState` | 生命周期状态类型（pending/detected/installing/installed/warming/warmed/logging_in/online/banned） | ✅ 内部使用 |
| `SweepResult` | Sweep 结果接口 | ✅ 内部使用 |
| `deviceDiscovery(adapter)` | 设备发现（同步平台→DB） | ✅ lifecycleSweep 内部调用 |
| `lifecycleSweep()` | 生命周期Sweep（核心：遍历所有设备按状态推进） | ✅ index.ts (启动时调用一次), test-panel.ts（动态import） |
| `resetLifecycle(deviceId)` | 重置设备生命周期 | ✅ test-panel.ts（动态import） |

---

#### src/agents/cloudphone/device-setup.ts (335行)
设备初始化 — TikTok安装、代理IP绑定、部署计划。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DeviceSetupResult` | 安装结果接口 | ✅ agents/cloudphone/index.ts re-export |
| `checkTikTokInstalled(adapter, deviceId, pkg)` | 检查TikTok是否已安装 | ✅ device-lifecycle.ts |
| `getCloudApkInfo(vmos)` | 获取云端APK信息 | ✅ device-lifecycle.ts |
| `ensureTikTokInstalled(adapter, deviceId, vmos)` | 确保TikTok已安装（upload→install→verify） | ✅ device-lifecycle.ts |
| `IpBindResult` | IP绑定结果接口 | ✅ 内部使用 |
| `autoBindDeviceIPs(config)` | 自动绑定设备IP（地区就近匹配） | ⚠️ 仅导出，未被调用 |
| `generateDeploymentPlan(config)` | 生成部署计划 | ⚠️ 仅导出，未被调用 |

---

#### src/agents/cloudphone/device-fresh.ts (690行)
一键新机 + IP切换 — 设备指纹刷新（VMOS模板替换 / ChinaC randomSystemInform）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DeviceFingerprint` | 设备指纹接口 | ✅ 内部使用 |
| `FreshResult` | 刷新结果接口 | ✅ ban-recovery/device-refresher.ts |
| `AutoTaskResult` | 自动任务结果 | ✅ 内部使用 |
| `DynamicProxyResult` | 动态代理结果 | ✅ 内部使用 |
| `autoSelectTemplate(vmos)` | 自动选择VMOS模板 | ✅ device-refresher.ts |
| `getDeviceFingerprint(padCode, vmos)` | 获取设备当前指纹 | ⚠️ 仅导出 |
| `validateFingerprint(fp)` | 验证指纹有效性 | ⚠️ 仅导出 |
| `refreshDeviceIdentity(padCode, vmos)` | 刷新设备身份（VMOS模板替换） | ✅ device-refresher.ts |
| `executeAutoTask(vmos, task)` | 执行自动化任务 | ✅ device-refresher.ts |
| `getProxyRegions(vmos)` | 获取可用代理地区 | ⚠️ 仅导出 |
| `buyDynamicProxies(vmos, count, country)` | 购买动态代理 | ⚠️ 仅导出 |
| `switchDeviceProxy(padCode, vmos, proxyId)` | 切换设备代理 | ✅ device-refresher.ts |
| `batchSwitchProxy(config)` | 批量切换代理 | ⚠️ 仅导出 |
| `ChinacFingerprint` | ChinaC 设备指纹接口 | ✅ 内部使用 |
| `getChinacFingerprint(phoneId)` | 获取ChinaC设备指纹 | ⚠️ 仅导出 |
| `refreshChinacIdentity(phoneId)` | 刷新ChinaC设备身份 | ✅ device-refresher.ts |
| `switchChinacProxy(phoneId, proxyArea)` | 切换ChinaC代理 | ⚠️ 仅导出 |

---

#### src/agents/cloudphone/device-mutex.ts (147行)
设备互斥锁 — 防止同一设备并发操作。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DeviceMutex` | 设备互斥锁（acquire/release，超时自动释放） | ✅ device-fresh.ts（通过 getDeviceMutex） |
| `getDeviceMutex()` | 单例获取 | ✅ device-fresh.ts |

---

#### src/agents/cloudphone/login-phase-mutex.ts (114行)
登录阶段互斥锁 — 全局同时只允许1台设备登录。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `LoginPhaseMutex` | 登录互斥锁（acquire/release，基于Redis） | ⚠️ 类定义未导出，仅通过 getLoginPhaseMutex 使用 |
| `getLoginPhaseMutex()` | 获取登录互斥锁 | ✅ agents/session/login-automation.ts |

---

#### src/agents/cloudphone/publish-phase-mutex.ts (102行)
发布阶段互斥锁 — 防止多设备同时发布。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PublishPhaseMutex` | 发布互斥锁 | ⚠️ 类定义未导出 |
| `getPublishPhaseMutex()` | 获取发布互斥锁 | ✅ agents/publish/publish-agent.ts |

---

#### src/agents/cloudphone/shell-executor.ts (314行)
Shell 执行器 — 封装 ChinaC ADB直连，提供设备属性查询。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ShellResult` | Shell结果接口 | ✅ agents/cloudphone/index.ts re-export |
| `DeviceProperties` | 设备属性接口 | ✅ agents/cloudphone/index.ts re-export |
| `ShellExecutor` | Shell执行器（exec/adb/getProp/getDeviceProperties/screenshot/fileExists/checkAppInstalled 等） | ✅ touch-automation.ts |
| `createShellExecutor(phoneId)` | 工厂函数创建 ShellExecutor | ✅ agents/cloudphone/index.ts re-export |

---

#### src/agents/cloudphone/touch-automation.ts (261行)
触控自动化 — TikTok 坐标自动化操作。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `TK_COORDS` | TikTok UI坐标常量（fyp/search/profile/upload/comments/dm/login/follow 各按钮坐标） | ✅ nurture/*（liker/commenter/follower/searcher/action-executor）, login-automation, publish-agent, outreach/* |
| `VMOSTouchAutomation` | 触控自动化类（tap/swipe/inputText/scroll/back/home 等） | ✅ 广泛使用（几乎所有操作模块） |

---

#### src/agents/cloudphone/vmos-guards.ts (290行)
VMOS API 防护 — 限流器 + 熔断器。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RateLimiterConfig` | 限流器配置接口 | ✅ 内部使用 |
| `RateLimiter` | 滑动窗口限流器 | ✅ vmos-api.ts（通过 getVMOSRateLimiter） |
| `CircuitState` | 熔断状态枚举 | ✅ 内部使用 |
| `CircuitBreakerConfig` | 熔断器配置接口 | ✅ 内部使用 |
| `CircuitBreakerStats` | 熔断统计接口 | ✅ 内部使用 |
| `CircuitBreaker` | 熔断器（CLOSED→OPEN→HALF_OPEN 状态机） | ✅ vmos-api.ts（通过 getVMOSCircuitBreaker） |
| `VMOS_RATE_LIMIT` | VMOS默认限流配置 | ✅ 内部使用 |
| `VMOS_CIRCUIT_BREAKER` | VMOS默认熔断配置 | ✅ 内部使用 |
| `getVMOSRateLimiter()` | 单例获取限流器 | ✅ vmos-api.ts |
| `getVMOSCircuitBreaker()` | 单例获取熔断器 | ✅ vmos-api.ts, index.ts |
| `resetVMOSGuards()` | 重置所有防护器 | ⚠️ 仅导出，未被调用 |

---

### 5.3 src/agents/account/ — 账号管理（6个文件）

#### src/agents/account/binding/device-binder.ts (368行)
设备-账号绑定 — 设备指纹质量评分 + 绑定策略。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DeviceBinding` | 绑定结果接口 | ⚠️ 仅内部使用 |
| `FingerprintQuality` | 指纹质量评级类型 | ⚠️ 仅内部使用 |
| `DeviceBinder` | 设备绑定器（assessQuality/bindDevice/unbindDevice/findBestDevice） | ⚠️ **未被外部引用** |
| `getDeviceBinder()` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 账号-设备绑定逻辑未接入系统主流程。

---

#### src/agents/account/binding/ip-region-strategy.ts (772行)
IP-地区策略 — 印尼地区代理分配 + 质量检查。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RegionStrategy` | 地区策略接口 | ✅ dashboard/alert-engine.ts |
| `IPBindingResult` | IP绑定结果接口 | ✅ dashboard/alert-engine.ts |
| `IPQualityCheck` | IP质量检查结果 | ✅ dashboard/alert-engine.ts |
| `IPRegionStrategy` | IP地区策略类（getBestRegion/getProxyForRegion/checkIPQuality） | ✅ alert-engine.ts（通过 getIPRegionStrategy） |
| `getIPRegionStrategy()` | 单例获取 | ✅ alert-engine.ts |

---

#### src/agents/account/import/account-importer.ts (672行)
账号批量导入 — Excel CSV + bcrypt 加密。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ImportAccount` | 导入账号接口 | ⚠️ 仅内部使用 |
| `ImportResult` | 导入结果接口 | ⚠️ 仅内部使用 |
| `AccountImporter` | 账号导入器（importFromExcel/importFromCSV/batchEncryptAndStore） | ✅ dashboard/index.ts（API /api/import） |
| `getAccountImporter()` | 单例获取 | ✅ dashboard/index.ts |

---

#### src/agents/account/profile/avatar-generator.ts (395行)
头像自动生成 — LLM生成印尼风格逼真头像 + 本地库fallback。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AvatarOptions` | 生成选项接口 | ⚠️ 仅内部使用 |
| `AvatarResult` | 生成结果接口 | ⚠️ 仅内部使用 |
| `AvatarGenerator` | 头像生成器（generate/batchGenerate/getFromLibrary） | ⚠️ **未被外部引用** |
| `getAvatarGenerator()` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 头像自动生成功能未接入注册/养号流程。

---

#### src/agents/account/profile/bio-editor.ts (108行)
TikTok Bio 编辑 — ADB自动化编辑个人资料Bio。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `BioEditResult` | 编辑结果接口 | ⚠️ 仅内部使用 |
| `BioEditor` | Bio编辑器（editBio） | ⚠️ **未被外部引用** |
| `getBioEditor()` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用 + 4个TODO（坐标未校准）** — Bio编辑逻辑依赖真机坐标，未集成。

---

#### src/agents/account/profile/profile-completer.ts (608行)
账号资料自动完善 — LLM生成完整Profile（bio/兴趣标签/生日/性别/地区/职业）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ProfileData` | Profile数据接口 | ✅ agents/account/profile/bio-editor.ts |
| `ProfileCompleteOptions` | 完善选项接口 | ✅ agents/account/profile/bio-editor.ts |
| `ProfileCompleteResult` | 完善结果接口 | ✅ agents/account/profile/bio-editor.ts |
| `ProfileCompleter` | Profile完善器（complete/completenessCheck） | ✅ bio-editor.ts（通过 getProfileCompleter） |
| `getProfileCompleter()` | 单例获取 | ✅ bio-editor.ts |

⚠️ **连锁未使用** — ProfileCompleter 只被 BioEditor 引用，而 BioEditor 本身未被外部引用。

---

#### src/agents/account/profile/username-generator.ts (349行)
用户名自动生成 — LLM批量生成印尼风格用户名 + 模板fallback。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `UsernameOptions` | 生成选项接口 | ⚠️ 仅内部使用 |
| `UsernameResult` | 生成结果接口 | ⚠️ 仅内部使用 |
| `UsernameGenerator` | 用户名生成器（generate/batchGenerate/getNextAvailable） | ⚠️ **未被外部引用** |
| `getUsernameGenerator()` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 用户名自动生成功能未接入账号创建流程。

---

### 5.4 src/agents/ban-recovery/ — 封禁恢复（4个文件 + index.ts）

#### src/agents/ban-recovery/index.ts (24行)
封禁恢复模块统一导出（BanDetector/DeviceRefresher/AccountReplacer/BanRecoveryOrchestrator）。

---

#### src/agents/ban-recovery/ban-detector.ts (355行)
封禁检测 — 多维度检测封号/限流/shadowban。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `BanCheckResult` | 检测结果接口（isBanned/banType/confidence/evidence） | ✅ ban-recovery-orchestrator, alert-engine, test-panel |
| `BanDetector` | 封禁检测器（check/checkBatch） | ✅ ban-recovery-orchestrator, alert-engine, test-panel（动态import） |
| `getBanDetector()` | 单例获取 | ✅ ban-recovery-orchestrator, alert-engine, test-panel |

---

#### src/agents/ban-recovery/device-refresher.ts (260行)
设备刷新 — 联合新机 + 换IP。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RefreshResult` | 刷新结果接口 | ✅ ban-recovery-orchestrator |
| `DeviceRefresher` | 设备刷新器（refresh/refreshIdentityOnly/switchProxy） | ✅ ban-recovery-orchestrator |
| `getDeviceRefresher()` | 单例获取 | ✅ ban-recovery-orchestrator |

---

#### src/agents/ban-recovery/account-replacer.ts (246行)
账号替换 — 从候选池中选取替换账号。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ReplaceResult` | 替换结果接口 | ✅ ban-recovery-orchestrator |
| `AccountReplacer` | 账号替换器（findReplacement/replaceAccount） | ✅ ban-recovery-orchestrator |
| `getAccountReplacer()` | 单例获取 | ✅ ban-recovery-orchestrator |

---

#### src/agents/ban-recovery/ban-recovery-orchestrator.ts (466行)
封禁恢复编排器 — 端到端恢复链：检测→停号→换机→换IP→绑新号→恢复养号。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RecoveryResult` | 恢复结果接口（success/steps/durationMs） | ✅ dashboard/alert-engine.ts |
| `RecoveryStats` | 恢复统计接口 | ✅ 内部使用 |
| `BanRecoveryOrchestrator` | 恢复编排器（recover/handleDeviceOffline/handleAccountBanned） | ✅ alert-engine.ts, dashboard/recovery.ts, workers/nurture.worker.ts |
| `getBanRecoveryOrchestrator()` | 单例获取 | ✅ alert-engine.ts, recovery.ts, cron-scheduler.ts |

---

### 5.5 src/agents/session/ — 会话管理（3个文件）

#### src/agents/session/login-automation.ts (528行)
TikTok 登录自动化 — 预热→登录→验证 全流程。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `deviceQuickWarmup(adapter, deviceId)` | 设备快速预热（安装TikTok+打开+浏览） | ✅ device-lifecycle.ts |
| `firstLaunchInit(adapter, deviceId)` | 首次启动初始化（权限授予） | ✅ device-lifecycle.ts |
| `firstLaunchInitFull(adapter, deviceId)` | 完整首次初始化 | ⚠️ 仅导出，未被调用 |
| `devicePoolWarmup(adapter, deviceId)` | 设备池预热（CPFS安装+打开+浏览+弹窗处理） | ✅ device-lifecycle.ts |
| `warmupAllIdleDevices(adapter)` | 预热所有空闲设备 | ⚠️ 仅导出，未被调用 |
| `LoginAccount` | 登录账号接口 | ✅ 内部使用 |
| `LoginResult` | 登录结果接口 | ✅ test-panel.ts |
| `loginTikTok(adapter, deviceId, account)` | 单设备登录 | ✅ device-lifecycle.ts |
| `batchLoginTikTok(adapter, accounts)` | 批量登录 | ⚠️ 仅导出，未被调用 |
| `loginByAccountId(adapter, deviceId, accountId)` | 按AccountID登录（从DB读取账号密码） | ✅ device-lifecycle.ts, test-panel.ts（动态import） |

🗑️ **@deprecated**: `L254: 旧版登录流程（ChinaC/v7 建议使用 deviceQuickWarmup 替代）`

---

#### src/agents/session/popup-handler.ts (297行)
弹窗处理器 — 自动识别和处理TikTok各类弹窗/验证码。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PopupType` | 弹窗类型（captcha/update/age_verify/login_expired/privacy/network） | ⚠️ 仅内部使用 |
| `PopupResult` | 处理结果接口 | ⚠️ 仅内部使用 |
| `PopupHandlerConfig` | 配置接口 | ⚠️ 仅内部使用 |
| `PopupHandler` | 弹窗处理器（detect/handle/handleCaptcha） | ⚠️ **未被外部引用** |
| `getPopupHandler(config?)` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 弹窗处理器未被登录/养号流程集成。
📝 **TODO**: `L132: 当 LLMClient 支持 multimodal content 后重构`

---

#### src/agents/session/session-vault.ts (212行)
会话保险库 — 设备登录会话状态管理。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SessionVaultConfig` | 配置接口 | ✅ 内部使用 |
| `DeviceSession` | 设备会话接口 | ✅ 内部使用 |
| `SessionAuditResult` | 审计结果接口 | ✅ 内部使用 |
| `SessionDetail` | 会话详情接口 | ✅ 内部使用 |
| `SessionVault` | 会话保险库（getSession/updateSession/invalidateSession/auditSessions） | ✅ recovery.ts, login-detector.ts |
| `getSessionVault(config?)` | 单例获取 | ✅ recovery.ts |

---

### 5.6 src/agents/nurture/ — 养号Agent（10个文件）

#### src/agents/nurture/action-executor.ts (229行)
养号行为执行器 — 协调各子模块执行完整的行为序列。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ActionType` | 行为类型 'browse'\|'like'\|'comment'\|'follow'\|'post'\|'search'\|'interact' | ✅ 内部使用 |
| `ActionResult` | 行为结果接口 | ✅ 内部使用 |
| `ActionPlan` | 行为计划接口 | ✅ test-panel.ts |
| `ExecutionReport` | 执行报告接口 | ✅ 内部使用 |
| `ActionExecutorConfig` | 执行器配置接口 | ✅ 内部使用 |
| `ActionExecutor` | 行为执行器（generateActionPlan/execute） | ✅ test-panel.ts（动态import）, 内部使用 |

---

#### src/agents/nurture/stage-engine.ts (617行)
养号阶段引擎 — 管理 D1-D9+ 各阶段行为参数递进。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `StageDefinition` | 阶段定义接口（行为类型/数量/频率/限制） | ✅ test-panel.ts |
| `NurtureActionType` | 养号行为类型 | ✅ 内部使用 |
| `DegradeReason` | 降级原因类型 | ✅ 内部使用 |
| `DegradeRecord` | 降级记录接口 | ✅ 内部使用 |
| `StageTransition` | 阶段切换接口 | ✅ 内部使用 |
| `StageEngine` | 阶段引擎（getStageDefinition/getCurrentStage/upgradeStage/degradeStage） | ✅ action-executor.ts, cron-scheduler.ts, nurture.worker.ts |
| `getStageEngine()` | 单例获取 | ✅ action-executor.ts, test-panel.ts |

---

#### src/agents/nurture/randomizer.ts (272行)
行为随机化器 — 时间抖动 + 行为多样化，防止模式检测。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RandomizerConfig` | 随机化配置接口 | ✅ 内部使用 |
| `NURTURE_RANDOMIZER_DEFAULTS` | 默认配置（minDelay=2s, maxDelay=8s, variance=0.3） | ✅ 内部使用 |
| `RandomizedSession` | 随机化会话接口 | ✅ 内部使用 |
| `Randomizer` | 随机化器（randomDelay/randomAction/randomSkip/randomBrowse） | ✅ 内部使用 |

---

#### src/agents/nurture/liker.ts (57行)
点赞器 — 模拟双击/按钮点赞。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `LikeResult` | 点赞结果接口 | ✅ action-executor.ts |
| `Liker` | 点赞器（like/doubleClickLike） | ✅ action-executor.ts |

---

#### src/agents/nurture/commenter.ts (73行)
评论器 — LLM生成自然评论 + ADB输入。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CommentStyle` | 评论风格类型 | ✅ 内部使用 |
| `CommentResult` | 评论结果接口 | ✅ action-executor.ts |
| `Commenter` | 评论器（generateComment/postComment） | ✅ action-executor.ts |

---

#### src/agents/nurture/follower.ts (49行)
关注器 — 模拟关注/取关操作。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `FollowResult` | 关注结果接口 | ✅ action-executor.ts |
| `Follower` | 关注器（follow/unfollow，无法检测关注状态） | ✅ action-executor.ts |

🗑️ **@deprecated**: `L37: VMOS 模式无法检测关注状态。调用方不应依赖返回值。`

---

#### src/agents/nurture/searcher.ts (55行)
搜索器 — 模拟TikTok搜索关键词。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SearchResult` | 搜索结果接口 | ✅ action-executor.ts |
| `Searcher` | 搜索器（searchKeyword/browseResults） | ✅ action-executor.ts |

---

#### src/agents/nurture/keyword-provider.ts (182行)
关键词供应器 — 从DB/配置加载搜索关键词。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `KeywordProvider` | 关键词供应器（getKeywords/getKeywordsByAccount/getRandomKeyword） | ✅ searcher.ts（通过 getKeywordProvider） |
| `getKeywordProvider()` | 单例获取 | ✅ searcher.ts |

---

#### src/agents/nurture/concurrency-controller.ts (189行)
并发控制器 — 全局并发槽管理，防止过度操作。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ConcurrencySlot` | 并发槽接口 | ✅ 内部使用 |
| `ConcurrencyStats` | 统计接口 | ✅ index.ts (startupHealthCheck) |
| `ConcurrencyController` | 并发控制器（acquire/release/getStats） | ✅ index.ts, nurture.worker.ts（通过 getConcurrencyController） |
| `getConcurrencyController()` | 单例获取 | ✅ index.ts, nurture.worker.ts |
| `resetConcurrencyController()` | 重置并发控制器 | ⚠️ 仅导出，未被调用 |

---

#### src/agents/nurture/logger.ts (244行)
养号专用日志器 — 行为日志写入 behavior_logs 表 + 文件日志。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `NurtureLogLevel` | 日志级别枚举 | ✅ 内部使用 |
| `NurtureLogEntry` | 日志条目接口 | ✅ 内部使用 |
| `CycleSummary` | 养号周期摘要 | ✅ 内部使用 |
| `DailyReport` | 日报接口 | ✅ 内部使用 |
| `NurtureLogger` | 养号日志器（logAction/logCycle/generateDailyReport） | ✅ 内部使用 |

---

### 5.7 src/agents/publish/ — 发布Agent（2个文件）

#### src/agents/publish/publish-agent.ts (166行)
发布执行器 — ADB自动化发布TikTok视频。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PublishConfig` | 发布配置接口 | ✅ 内部使用 |
| `PublishResult` | 发布结果接口 | ✅ 内部使用 |
| `PublishAgent` | 发布Agent（publish/publishBatch） | ✅ action-executor.ts, workers/publish.worker.ts |

---

#### src/agents/publish/scheduler.ts (44行)
发布调度器（Agent侧）— 简单发布时间管理。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PublishScheduler` | 发布调度器 | ✅ master/scheduler/task-expander.ts |
| `NurtureTester` | 养号测试器 | ⚠️ 仅导出，未被实例化 |

---

### 5.8 src/agents/qa/ — 质检Agent（2个文件）

#### src/agents/qa/qa-agent.ts (300行)
质检Agent — 6维度技术质量检查 + AI内容审核。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `QCCheckType` | 检查类型 'duration'\|'resolution'\|'filesize'\|'subtitle'\|'cta'\|'content' | ✅ 内部使用 |
| `QCCheckResult` | 检查结果接口 | ✅ 内部使用 |
| `QCConfig` | 质检配置接口 | ✅ 内部使用 |
| `QCReport` | 质检报告接口 | ✅ agents/qa/pipeline.ts, agents/script/script-generator.ts |
| `QAAgent` | 质检Agent（runQualityChecks/scoreScript）。6维度：时长/分辨率/文件大小/字幕/CTA/内容 | ✅ agents/qa/pipeline.ts |
| `getQAAgent(config?)` | 单例/自定义获取 | ✅ agents/qa/pipeline.ts |

---

#### src/agents/qa/pipeline.ts (62行)
质检流水线 — 串联 QAAgent + 额外功能。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PipelineConfig` | 流水线配置 | ✅ 内部使用 |
| `QAPipeline` | 质检流水线 | ⚠️ 仅导出，未被外部实例化 |
| `FollowbackChecker` | 回关检查器 | ⚠️ 仅导出，未被外部实例化 |
| `DMGenerator` | DM私信生成器（生成3轮话术） | ✅ services/outreach/dm-engine.ts |

---

### 5.9 src/agents/risk/ — 风控Agent

#### src/agents/risk/health-scorer.ts (104行)
账号健康分计算 — 多维度加权评分。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `RiskLevel` | 风险等级 'normal'\|'warning'\|'critical'\|'banned' | ✅ 内部使用 |
| `HealthFactor` | 健康因子接口 | ✅ 内部使用 |
| `HealthScore` | 健康分接口 | ✅ 内部使用 |
| `ScoreInput` | 评分输入接口 | ✅ dashboard/alert-engine.ts |
| `HealthScorer` | 健康评分器（calculateScore/getRiskLevel） | ✅ dashboard/alert-engine.ts |

---

### 5.10 src/agents/script/ — 脚本Agent（9个文件）

#### src/agents/script/script-generator.ts (796行，最大Agent文件)
脚本生成器 — LLM生成视频脚本 + QA + 去重 + 重试。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ScriptOutput` | 脚本输出接口（caption/hashtags/scriptText/hooks/qaPassed） | ✅ test-panel.ts |
| `ScriptGenConfig` | 生成配置接口 | ✅ 内部使用 |
| `ScriptQAResult` | QA结果接口 | ✅ 内部使用 |
| `ScriptGenerator` | 脚本生成器（generate/generateWithRetry/generateBatch） | ✅ test-panel.ts, workers/jobs.worker.ts |

---

#### src/agents/script/skill-loader.ts (237行)
Skill配置加载器 — 从 skills/ 目录加载JSON模板。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SkillMeta` | Skill元数据接口（id/name/category权重/热度） | ✅ script-generator, prompt-builder, script.ts types |
| `SkillCategory` | Skill类别类型 | ✅ 内部使用 |
| `SkillPromptTemplate` | Prompt模板接口 | ✅ 内部使用 |
| `SkillKeywords` | 关键词接口 | ✅ test-panel.ts |
| `SkillScriptTemplates` | 脚本模板接口 | ✅ 内部使用 |
| `SkillTitleTemplates` | 标题模板接口 | ✅ 内部使用 |
| `SkillCTATemplates` | CTA模板接口 | ✅ 内部使用 |
| `FullSkillData` | 完整Skill数据接口 | ✅ test-panel.ts |
| `SkillLoader` | Skill加载器（loadAll/getSkill/getFullSkillData） | ✅ script-generator.ts, test-panel.ts |

---

#### src/agents/script/grok-client.ts (140行)
Grok API 客户端 — xAI Grok 模型专用客户端。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `GrokConfig` | 配置接口 | ⚠️ 仅内部使用 |
| `GrokResponse` | 响应接口 | ⚠️ 仅内部使用 |
| `GrokClient` | Grok客户端（generateScript/generateComment/chat） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 功能已被统一 LLMClient（LLM_PRESETS.grok）替代。

---

#### src/agents/script/prompt-builder.ts (111行)
Prompt构建器 — 组装 Skill 上下文 → 完整Prompt。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PromptContext` | Prompt上下文接口 | ⚠️ 仅内部使用 |
| `PromptBuilder` | Prompt构建器（buildScriptPrompt/buildTitlePrompt/buildCTAPrompt） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — Prompt构建逻辑已内联到 ScriptGenerator。

---

#### src/agents/script/script-parser.ts (153行)
脚本解析器 — 解析LLM输出的JSON脚本。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ParsedScript` | 解析后脚本接口 | ⚠️ 仅内部使用 |
| `ValidationRules` | 验证规则接口 | ⚠️ 仅内部使用 |
| `ScriptParser` | 脚本解析器（parse/validate/extractHashtags） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 解析逻辑已内联到 ScriptGenerator。

---

#### src/agents/script/skill-allocator.ts (193行)
Skill分配器 — 基于账号画像 + 历史表现分配Skill。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `SkillAllocation` | 分配结果接口 | ⚠️ 仅内部使用 |
| `SkillPerformance` | Skill表现接口 | ⚠️ 仅内部使用 |
| `SkillAllocator` | Skill分配器（allocate/analyzePerformance/rebalance） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — Skill分配逻辑未接入 script-generator。

---

#### src/agents/script/compliance-checker.ts (165行)
合规检查器 — 敏感词/违禁内容检测。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ComplianceIssue` | 合规问题接口 | ⚠️ 仅内部使用 |
| `ComplianceResult` | 合规结果接口 | ⚠️ 仅内部使用 |
| `ComplianceChecker` | 合规检查器（check/checkBatch/loadBlacklist） | ⚠️ **未被外部引用** |
| `getComplianceChecker()` | 单例获取 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 合规检查未集成到脚本/视频审核流程。

---

#### src/agents/script/dedup-checker.ts (111行)
去重检查器 — 基于文本相似度的标题去重。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DedupEntry` | 去重条目接口 | ⚠️ 仅内部使用 |
| `DedupChecker` | 去重检查器（check/isDuplicate/getHistory） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 去重逻辑已由 media-dedup.ts 替代。

---

#### src/agents/script/calendar-reader.ts (77行)
内容日历阅读器 — 读取节假日/特殊日期。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CalendarEntry` | 日历条目接口 | ⚠️ 仅内部使用 |
| `CalendarReader` | 日历阅读器（getToday/getUpcoming/isHoliday） | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 内容日历数据未接入脚本生成流程。

---

#### src/agents/script/trend-scraper.ts (186行)
热点抓取器 — 通过 Tikhub 获取TikTok热搜。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `TrendData` | 热点数据接口 | ✅ prompt-builder.ts |
| `SkillTrendMatch` | Skill-热点匹配接口 | ✅ 内部使用 |
| `TrendScraper` | 热点抓取器（getTrending/findSkillMatches） | ✅ test-panel.ts（动态import） |
| `getTrendScraper()` | 单例获取 | ✅ test-panel.ts |

---

### 5.11 src/agents/video/ — 视频Agent

#### src/agents/video/video-agent.ts (467行)
视频生产Agent — 关键帧→视频片段→TTS→字幕→合成 全流程。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `VideoClip` | 视频片段接口 | ✅ 内部使用 |
| `ComposeConfig` | 合成配置接口 | ✅ 内部使用 |
| `VideoGenResult` | 生成结果接口 | ✅ 内部使用 |
| `VideoAgent` | 视频Agent（generateFromScript/generateImage/generateVideoClip/addTTS/addSubtitles/composeFinal） | ✅ workers/jobs.worker.ts |

---

## 6. src/services/ — 服务层

### 6.1 src/services/tikhub-client.ts (478行)
Tikhub TikTok 数据API — 用户信息/视频数据/热搜。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `TikhubVideoData` | 视频数据接口 | ✅ 内部使用 |
| `TikhubUserProfile` | 用户档案接口 | ✅ 内部使用 |
| `TikhubSyncResult` | 同步结果接口 | ✅ 内部使用 |
| `TikhubClient` | Tikhub客户端（getUserProfile/getVideoData/getTrendingSearchwords/getTrendingPosts/syncAccounts） | ✅ ban-detector, qa-agent, trend-scraper, alert-engine, test-panel, dashboard/index |
| `getTikhubClient()` | 单例获取 | ✅ ban-detector, qa-agent, trend-scraper, alert-engine, test-panel, dashboard/index |

---

### 6.2 src/services/media/ — 媒体服务（6个文件）

#### src/services/media/nano-banana.ts (126行)
Nano Banana 图像生成 — 关键帧生成。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `NanoBananaConfig` | 配置接口 | ✅ 内部使用 |
| `NanoBananaResult` | 结果接口 | ✅ 内部使用 |
| `NanoBananaClient` | Nano Banana客户端（generateImage） | ✅ agents/video/video-agent.ts |

---

#### src/services/media/grok-video.ts (240行)
Grok Video 生成 — xAI 视频生成 + 模型路由。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `GrokVideoConfig` | 配置接口 | ✅ 内部使用 |
| `GrokVideoResult` | 结果接口 | ✅ 内部使用 |
| `GrokVideoClient` | Grok视频客户端 | ✅ agents/video/video-agent.ts |
| `VideoModelType` | 视频模型类型 | ✅ agents/video/video-agent.ts |
| `ModelRouteRule` | 路由规则接口 | ✅ 内部使用 |
| `ModelRouter` | 模型路由器（route/selectBest） | ✅ agents/video/video-agent.ts |
| `RateLimiter` | 限流器（视频API专用） | ✅ agents/video/video-agent.ts |

---

#### src/services/media/kling-video.ts (238行)
Kling 视频生成 — 快影AI视频生成。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `KlingConfig` | 配置接口 | ✅ 内部使用 |
| `KlingResult` | 结果接口 | ✅ 内部使用 |
| `KlingClient` | Kling客户端（generateVideo/checkStatus/download） | ✅ agents/video/video-agent.ts |

---

#### src/services/media/grok-imagine.ts (155行)
Grok Imagine 图片生成 — xAI 文生图。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ImagineConfig` | 配置接口 | ⚠️ 仅内部使用 |
| `ImagineResult` | 结果接口 | ⚠️ 仅内部使用 |
| `GrokImagineClient` | Grok Imagine客户端 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — 图片生成已切换到 NanoBanana。

---

#### src/services/media/media-uploader.ts (352行)
媒体上传器 — 跨平台文件上传（VMOS CPFS + ChinaC CPFS）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `UploadResult` | 上传结果接口 | ✅ 内部使用 |
| `BatchUploadResult` | 批量上传结果接口 | ✅ 内部使用 |
| `MediaUploader` | 媒体上传器（uploadFile/uploadVideo/uploadImage/batchUpload/distributeToDevices） | ✅ agents/nurture/action-executor.ts, agents/publish/publish-agent.ts, agents/cloudphone/index.ts |

---

#### src/services/media/tts-client.ts (70行)
TTS 语音合成 — ElevenLabs/edge-tts。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `TTSConfig` | TTS配置接口 | ✅ 内部使用 |
| `TTSResult` | TTS结果接口 | ✅ 内部使用 |
| `TTSClient` | TTS客户端（synthesize） | ✅ workers/jobs.worker.ts |

---

### 6.3 src/services/compose/ — 合成服务

#### src/services/compose/cta-overlay.ts (64行)
CTA叠加层 — FFmpeg 视频合成+缩略图。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `CTAOverlay` | CTA叠加层 | ⚠️ **未被外部引用**（功能已返回 video-agent.ts 内联） |
| `Encoder` | 视频编码器 | ⚠️ **未被外部引用** |
| `ThumbnailGenerator` | 缩略图生成器 | ⚠️ **未被外部引用** |

⚠️ **整个模块未被引用** — CTA叠加/编码/缩略图功能已在 VideoAgent 内部实现。

---

### 6.4 src/services/outreach/ — 引流服务（3个文件）

#### src/services/outreach/dm-engine.ts (144行)
DM私信引擎 — 3轮递进话术私信。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `DMRound` | 私信轮次类型 1\|2\|3 | ✅ 内部使用 |
| `DMFunnelState` | 漏斗状态接口 | ✅ 内部使用 |
| `DMEngine` | DM引擎（sendDM/sendSequence/checkReply） | ✅ dashboard/index.ts, workers/outreach.worker.ts |

---

#### src/services/outreach/fan-scraper.ts (40行)
粉丝刮削器 — 抓取目标用户列表。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `FanProfile` | 粉丝档案接口 | ⚠️ 仅内部使用 |
| `FanScraper` | 粉丝刮削器 | ⚠️ **未被外部引用** |

---

#### src/services/outreach/follow-engine.ts (47行)
关注引擎 — 批量关注目标用户。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `FollowTarget` | 关注目标接口 | ⚠️ 仅内部使用 |
| `FollowEngine` | 关注引擎 | ⚠️ **未被外部引用** |

---

### 6.5 src/services/publish/ — 发布服务（3个文件）

#### src/services/publish/publish-event-bus.ts (185行)
发布事件总线 — 发布生命周期事件（acquired→started→success/failed/skipped）。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PublishAcquiredEvent` | 获取事件接口 | ✅ 内部使用 |
| `PublishSuccessEvent` | 成功事件接口 | ✅ 内部使用 |
| `PublishFailedEvent` | 失败事件接口 | ✅ 内部使用 |
| `PublishRevertedEvent` | 回退事件接口 | ✅ 内部使用 |
| `PublishSkippedEvent` | 跳过事件接口 | ✅ 内部使用 |
| `PublishEventMap` | 事件类型映射 | ✅ 内部使用 |
| `getPublishEventBus()` | 单例获取 | ✅ publish-state-machine.ts |
| `registerDefaultSubscribers()` | 注册默认事件订阅者（记录operation_logs） | ✅ index.ts (bootstrap) |

---

#### src/services/publish/publish-scheduler.ts (208行)
发布调度器 — 按时段窗口（14:00/16:00/18:00）调度发布。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `PublishCandidate` | 候选视频接口 | ✅ 内部使用 |
| `DispatchResult` | 分发结果接口 | ✅ 内部使用 |
| `PublishScheduler` | 发布调度器（schedule/dispatch/cancel） | ✅ 通过 getPublishScheduler（被 cron-scheduler 驱动） |
| `getPublishScheduler()` | 单例获取 | ✅ master/scheduler/task-expander.ts |

---

#### src/services/publish/publish-state-machine.ts (439行)
发布状态机 — 视频 + 发布请求的完整生命周期状态管理。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AcquireResult` | 获取结果类型 | ✅ workers/publish.worker.ts |
| `TikhubVerifyResult` | 验证结果类型 | ✅ workers/verify.worker.ts |
| `PublishContext` | 发布上下文接口 | ✅ 内部使用 |
| `PublishStateMachine` | 发布状态机（acquire/confirm/verify/revert/skip/retry） | ✅ workers/publish.worker.ts, workers/verify.worker.ts |
| `getPublishStateMachine()` | 单例获取 | ✅ workers/publish.worker.ts, workers/verify.worker.ts |

---

### 6.6 src/services/analytics/ — 分析服务

#### src/services/analytics/script-performance.ts (237行)
脚本表现分析 — 收集视频数据反馈，计算各 Skill/角度表现。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AnglePerformance` | 角度表现接口 | ✅ 内部使用 |
| `PerformanceReport` | 表现报告接口 | ✅ 内部使用 |
| `ScriptPerformanceAnalyzer` | 脚本表现分析器（collectVideoData/analyzePerformance/generateReport） | ✅ master/scheduler/cron-scheduler.ts |
| `getScriptPerfAnalyzer()` | 单例获取 | ✅ cron-scheduler.ts |

---

### 6.7 src/services/session/ — 会话服务

#### src/services/session/login-detector.ts (135行)
登录状态检测 — 多维度检测设备是否已登录TikTok。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `ProfileLoginCheck` | Profile登录检查接口 | ✅ 内部使用 |
| `BatchCheckOptions` | 批量检查选项 | ✅ 内部使用 |
| `LoginStatus` | 登录状态接口 | ✅ 内部使用 |
| `AuditResult` | 审计结果接口 | ✅ 内部使用 |
| `LoginDetector` | 登录检测器（checkLogin/batchCheck/defaultCheck） | ✅ agents/session/login-automation.ts |
| `getLoginDetector()` | 单例获取 | ✅ login-automation.ts |

---

## 7. src/workers/ — Worker进程（6个文件，由PM2独立管理）

### src/workers/jobs.worker.ts (439行)
综合任务Worker — 视频生成 + 脚本生成。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `processVideoJob(job, agent)` | 处理视频生成Job | ✅ 由 PM2 启动（独立进程） |
| `processScriptJob(job)` | 处理脚本生成Job | ✅ 由 PM2 启动 |

---

### src/workers/nurture.worker.ts (175行)
养号 Worker — 消费 tk-nurture 队列，阶段管理。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| 无导出 | 通过 createWorker 挂载 processor | ✅ PM2 |

🗑️ **@deprecated**: `L31: VMOS path — Chinac设备已通过upload+distribute安装`

---

### src/workers/publish.worker.ts (76行)
发布 Worker — 消费 tk-publish 队列，执行发布。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `publishHandler(job)` | 发布任务处理器（acquire→发布→confirm） | ✅ PM2 |

---

### src/workers/verify.worker.ts (84行)
验证 Worker — 消费 tk-verify 队列，Tikhub验证发布。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `VerifyJobData` | 验证Job数据接口 | ✅ 内部使用 |
| `verifyHandler(job)` | 验证任务处理器（延迟→Tikhub查询→状态机confirm） | ✅ PM2 |

---

### src/workers/outreach.worker.ts (31行)
引流 Worker — 消费 tk-outreach 队列，私信发送。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `processOutreachJob(job)` | 引流任务处理器（调用DMEngine） | ✅ PM2 |

---

### src/workers/risk.worker.ts (31行)
风控 Worker — 消费 tk-risk 队列，巡检+评分。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `processRiskJob(job)` | 风控任务处理器（调用AlertEngine.patrol） | ✅ PM2 |

---

## 8. src/dashboard/ — 操作面板（3个文件）

### src/dashboard/index.ts (2816行，最大文件，174KB)
操作中心完整前端 + API（3099端口）。4个Tab：概览 | 操作中心 | 账号管理 | 系统设置。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `startPanelServer(port)` | 启动Dashboard + REST API服务器 | ✅ index.ts (bootstrap) |

---

### src/dashboard/alert-engine.ts (714行)
告警引擎 — 规则驱动的告警检测 + 自动处置 + 5分钟巡检。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `AlertRule` | 告警规则接口 | ✅ 内部使用 |
| `AlertResult` | 告警结果接口 | ✅ 内部使用 |
| `AlertEngine` | 告警引擎（patrol/scoreAllAccounts/triggerAlert/autoAction） | ✅ index.ts, dashboard/index.ts, workers/risk.worker.ts |
| `getAlertEngine()` | 单例获取 | ✅ index.ts, test-panel.ts, dashboard/index.ts, workers/risk.worker.ts |

---

### src/dashboard/recovery.ts (332行)
自动处置函数 — 设备离线/登录过期/封号的自动恢复操作。

| 导出 | 作用 | 引用者 |
|------|------|--------|
| `handleDeviceOffline(padCode)` | 处理设备离线（重启+检测） | ✅ alert-engine.ts |
| `handleLoginExpired(padCode)` | 处理登录过期（重登） | ✅ alert-engine.ts |
| `handleAccountBanned(accountId, padCode)` | 处理账号被封（触发恢复编排器） | ✅ alert-engine.ts, dashboard/index.ts |
| `autoRecoveryCheck(padCodes)` | 批量自动恢复检查 | ⚠️ 仅导出，未被调用 |
| `reduceNurtureRate(accountId, percent)` | 降低养号频率 | ✅ alert-engine.ts |
| `pauseNewAccountNurture()` | 暂停新号养号 | ✅ alert-engine.ts, dashboard/index.ts |
| `globalPause(minutes)` | 全局暂停（所有操作） | ✅ alert-engine.ts, dashboard/index.ts |
| `suspendAccountByAlert(padCode, reason)` | 因告警暂停账号 | ✅ alert-engine.ts |

---

## 9. src/scripts/ — 迁移脚本

### src/scripts/migrate-encrypt-passwords.ts (51行)
一次性迁移：明文密码 → AES-256-GCM 加密。

无导出，独立运行：`node dist/scripts/migrate-encrypt-passwords.js`

---

## 10. 死代码汇总 ⚠️

以下模块/函数已实现但未被任何外部代码引用，属于潜在死代码：

### 整个模块未被引用

| 模块 | 行数 | 状态 |
|------|------|------|
| `agents/account/binding/device-binder.ts` | 368 | 账号-设备绑定未接入 |
| `agents/account/profile/avatar-generator.ts` | 395 | 头像生成未接入 |
| `agents/account/profile/bio-editor.ts` | 108 | Bio编辑器未接入（4个TODO坐标未校准） |
| `agents/account/profile/username-generator.ts` | 349 | 用户名生成未接入 |
| `agents/session/popup-handler.ts` | 297 | 弹窗处理未集成（1个TODO标记） |
| `agents/script/grok-client.ts` | 140 | 已被统一LLMClient替代 |
| `agents/script/prompt-builder.ts` | 111 | 功能已内联到ScriptGenerator |
| `agents/script/script-parser.ts` | 153 | 功能已内联到ScriptGenerator |
| `agents/script/skill-allocator.ts` | 193 | Skill分配未接入 |
| `agents/script/compliance-checker.ts` | 165 | 合规检查未集成 |
| `agents/script/dedup-checker.ts` | 111 | 已被media-dedup.ts替代 |
| `agents/script/calendar-reader.ts` | 77 | 内容日历未接入 |
| `services/media/grok-imagine.ts` | 155 | 图片生成已切换到NanoBanana |
| `services/compose/cta-overlay.ts` | 64 | 功能已在VideoAgent内联 |
| `services/outreach/fan-scraper.ts` | 40 | 粉丝刮削未接入 |
| `services/outreach/follow-engine.ts` | 47 | 关注引擎未接入 |
| `lib/whatsapp-client.ts` | 129 | WhatsApp告警未接入alert-engine |
| `lib/selector-loader.ts` | 118 | 选择器系统未被使用（所有操作使用硬编码TK_COORDS） |

### 未被引用的导出函数

| 文件 | 函数 | 说明 |
|------|------|------|
| `lib/logger.ts` | `logBehavior()` | 未在其他模块中调用 |
| `lib/logger.ts` | `logAPI()` | 未在其他模块中调用 |
| `lib/database.ts` | `closePool()` | 未在关闭流程中调用 |
| `lib/db-helpers.ts` | `withTransaction()` | 未使用事务包装 |
| `lib/db-helpers.ts` | `withConnection()` | 未使用连接包装 |
| `lib/redis-client.ts` | `isBullMQCompatible()` | queues内部自己检查 |
| `lib/redis-client.ts` | `closeRedis()` | 未在关闭流程中调用 |
| `lib/queues.ts` | `getQueueSync()` | 未使用同步版 |
| `lib/queues.ts` | `closeAllQueues()` | 未在关闭流程中调用 |
| `lib/llm-client.ts` | `resetLLMStats()` | 未调用 |
| `lib/llm-client.ts` | `getDefaultFallbackChain()` | ScriptGenerator自己构建链 |
| `lib/error-codes.ts` | `publishError()` | 未使用工厂函数 |
| `lib/error-codes.ts` | `fatalError()` | 未使用工厂函数 |
| `lib/error-codes.ts` | `logAppError()` | 未在catch块中调用 |
| `lib/cost-logger.ts` | `checkBudget()` | 月度预算熔断未接入pipeline |
| `lib/operation-logger.ts` | `getRecentOps()` | 未调用 |
| `lib/utils.ts` | `shuffle()` | 未在其他模块中使用 |
| `lib/utils.ts` | `formatDate()` | 未在其他模块中使用 |
| `lib/utils.ts` | `formatJakartaTime()` | 未在其他模块中使用 |
| `config/device-properties.ts` | `UA_POOL/SCREEN_RESOLUTIONS/CPU_POOL/MEMORY_POOL` | 仅内部使用的静态池 |
| `config/device-properties.ts` | `toVMOSProps()`, `tkDefaultFingerprint()`, 多个 `@deprecated` 函数 | 旧版兼容导出 |
| `agents/publish/scheduler.ts` | `NurtureTester` | 测试类，未被实例化 |
| `agents/qa/pipeline.ts` | `QAPipeline`, `FollowbackChecker` | 未被外部实例化 |
| `agents/master/reporter.ts` | `Reporter`, `Dashboard` | 未被外部实例化 |
| `agents/nurture/concurrency-controller.ts` | `resetConcurrencyController()` | 未被调用 |
| `agents/cloudphone/device-setup.ts` | `autoBindDeviceIPs()`, `generateDeploymentPlan()` | 未被调用 |
| `agents/cloudphone/device-fresh.ts` | 多个辅助函数（`getDeviceFingerprint`, `validateFingerprint`, `getProxyRegions`, `buyDynamicProxies`, `batchSwitchProxy`, `getChinacFingerprint`, `switchChinacProxy`） | 仅导出未被调用 |
| `agents/cloudphone/vmos-guards.ts` | `resetVMOSGuards()` | 未被调用 |
| `agents/session/login-automation.ts` | `firstLaunchInitFull()`, `warmupAllIdleDevices()`, `batchLoginTikTok()` | 仅导出未被调用 |
| `dashboard/recovery.ts` | `autoRecoveryCheck()` | 未被调用 |

---

## 11. @deprecated 标记汇总 🗑️

| 文件 | 行号 | 内容 |
|------|------|------|
| `vmos-api.ts` | L532-537 | `simulateTouch()`, `simulateSwipe()` — 请用 input tap/swipe 替代 |
| `vmos-api.ts` | L609 | 旧 `getADBConnection` 签名 — 请用新版 |
| `follower.ts` | L37 | VMOS模式无法检测关注状态 |
| `login-automation.ts` | L254 | 旧版登录流程 — ChinaC/v7 建议用 deviceQuickWarmup |
| `device-properties.ts` | L317-371 | 9个旧导出函数标注 @deprecated |
| `nurture.worker.ts` | L31 | VMOS path — Chinac设备已通过upload+distribute安装 |

---

## 12. 关键风险 & 建议

### 建议清理（低风险）
1. 删除17个完全未被引用的模块（约4000行），减小维护面
2. 移除22个未被调用的导出函数，保持接口精简
3. 清理 device-properties.ts 中9个 @deprecated 兼容导出

### 待集成（中优先级）
1. `popup-handler.ts` — 需要集成到 login-automation/nurture流程
2. `compliance-checker.ts` — 需要集成到 script-generator QA阶段
3. `whatsapp-client.ts` — 需要接入 alert-engine 的 sendAlert
4. `cost-logger.checkBudget()` — 需要接入 pipeline 做月度预算熔断
5. `avatar-generator.ts` + `username-generator.ts` — 需要接入账号创建流程

### TODO 技术债
1. `bio-editor.ts`: 4个真机坐标校准 TODO
2. `popup-handler.ts`: LLM multimodal 支持
3. `media-dedup.ts`: 数据库迁移（dedup_text_hash/dedup_image_hash 列）
4. `pipeline.ts`: 视频重新生成 + DB查询逻辑

---

_索引完成时间：2026-06-10 | 覆盖 92 个 .ts 文件 | 总行数 ~28,000_
