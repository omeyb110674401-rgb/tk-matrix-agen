# TK矩阵 — 文档索引导航

> 生成: 2026-06-10 | 维护: 小窝

---

## 🚀 快速入门

| 文档 | 用途 |
|------|------|
| [OPERATIONS.md](./OPERATIONS.md) | 运维手册：启动/检查/排障/监控 |
| [HANDOVER-2026-06-10.md](./HANDOVER-2026-06-10.md) | 最新交接文档 (2026-06-10 全部变更) |
| [TODO.md](./TODO.md) | 遗留问题 + 进度追踪 |
| [function-checklist.md](./function-checklist.md) | 功能完备检查表 |

---

## 🏗️ 系统架构

| 文档 | 内容 |
|------|------|
| [PLATFORM-COMPATIBILITY.md](./PLATFORM-COMPATIBILITY.md) | 跨平台兼容性规范 (VMOS→ChinaC) |
| [chinac-api-complete-mapping.md](./chinac-api-complete-mapping.md) | **ChinaC 全量 API 映射 (136端点)** ⭐ |
| [chinac-api-test-report.md](./chinac-api-test-report.md) | ChinaC API 连通性测试报告 |
| [CHINAC-DEPLOY-FLOW-V2.md](./CHINAC-DEPLOY-FLOW-V2.md) | ChinaC 部署流程 |
| [REFACTOR-ROADMAP.md](./REFACTOR-ROADMAP.md) | 重构路线图 |

---

## 🌐 ChinaC API 文档 (按模块)

| 类别 | 目录 | 端点数 |
|------|------|:--:|
| 概览 | [overview/](./chinac-api-docs/overview/) | 6 |
| 生命周期 | [lifecycle/](./chinac-api-docs/lifecycle/) | 6 |
| 操作 | [operate/](./chinac-api-docs/operate/) | 26 |
| 直连 | [direct/](./chinac-api-docs/direct/) | 10 |
| Shell | [shell/](./chinac-api-docs/shell/) | 55 |
| 网络 | [network/](./chinac-api-docs/network/) | 13 |
| 镜像 | [image/](./chinac-api-docs/image/) | 5 |
| 群组 | [group/](./chinac-api-docs/group/) | 5 |
| 直播 | [live/](./chinac-api-docs/live/) | 9 |
| 授权 | [author/](./chinac-api-docs/author/) | 5 |
| 基础 | [base/](./chinac-api-docs/base/) | 2 |

---

## 📋 开发与迁移

| 文档 | 内容 |
|------|------|
| [archive/VMOS-to-ChinaC-MIGRATION.md](./archive/VMOS-to-ChinaC-MIGRATION.md) | VMOS→ChinaC 迁移方案 |
| [archive/VMOS-to-ChinaC-MIGRATION-v2.md](./archive/VMOS-to-ChinaC-MIGRATION-v2.md) | 迁移方案 v2 |
| [archive/MIGRATION-TEST-REPORT.md](./archive/MIGRATION-TEST-REPORT.md) | 迁移测试报告 |
| [MAINTENANCE-PLAN.md](./MAINTENANCE-PLAN.md) | 维护计划 |
| [CHINAC-PIPELINE-PLAN.md](./CHINAC-PIPELINE-PLAN.md) | ChinaC Pipeline 规划 |
| [TECH-ACCEPTANCE-PLAN.md](./TECH-ACCEPTANCE-PLAN.md) | 技术验收计划 |

---

## 🧪 专项文档

| 文档 | 内容 |
|------|------|
| [PROXY-INTELLIGENCE.md](./PROXY-INTELLIGENCE.md) | 代理智能策略 |
| [design/device-lifecycle-pipeline.md](./design/device-lifecycle-pipeline.md) | 设备生命周期管线设计 |
| [vmos-api/](./vmos-api/) | 旧 VMOS API 文档 (4个) |
| [adspower-api-reference.md](./adspower-api-reference.md) | AdsPower API 参考 |
| [kling-api-reference.md](./kling-api-reference.md) | Kling API 参考 |

---

## 📝 交接文档 (按时间)

| 日期 | 文档 |
|------|------|
| 2026-06-10 | [HANDOVER-2026-06-10.md](./HANDOVER-2026-06-10.md) ⭐ |
| 2026-06-09 | [HANDOVER-2026-06-09.md](./HANDOVER-2026-06-09.md) |
| 2026-06-07 | [HANDOVER-2026-06-07.md](./HANDOVER-2026-06-07.md) |
| 2026-06-05 | [HANDOVER-2026-06-05.md](./HANDOVER-2026-06-05.md) |
| 2026-06-03 | [archive/HANDOVER-2026-06-03.md](./archive/HANDOVER-2026-06-03.md) |
| 2026-06-04 | [archive/DAILY-2026-06-04.md](./archive/DAILY-2026-06-04.md) |

---

## 🗄️ 数据库

| 文件 | 内容 |
|------|------|
| [migrations/001_chinac_migration.sql](../migrations/001_chinac_migration.sql) | ChinaC 迁移DDL |
| [migrations/002_chinac_fresh.sql](../migrations/002_chinac_fresh.sql) | 一键新机DDL |
| [migrations/003_publish_attempts.sql](../migrations/003_publish_attempts.sql) | 发布重试计数 |
| [migrations/006_cleanup_dead_tables.sql](../migrations/006_cleanup_dead_tables.sql) | 废弃表清理 (今日) |

---

## 📊 工作区文档

| 文件 | 位置 |
|------|------|
| 全量代码功能与数据库文档 | `workspace/TK矩阵-全量代码功能与数据库文档.md` |
| 系统架构审查报告 v2 | `workspace/系统架构审查报告-v2-实情校正版.md` |
| 三路专家审查报告 | `workspace/三路专家审查-最终报告.md` |
| SOW 对照表 | `workspace/SOW-对照表.md` |
| SOW 补漏设计 | `workspace/SOW补漏-设计初稿.md` |
| 人设 Skills 设计 | `workspace/人设Skills系统-设计文档.md` |
| 客户体验评估 | `workspace/客户体验评估报告.md` |
| 全系统功能核验 | `workspace/全系统功能核验报告.md` |
| 剩余工作全景图 | `workspace/剩余工作全景图.md` |

---

_维护: 小窝 (AI管家) | 150+ 文档已索引_
