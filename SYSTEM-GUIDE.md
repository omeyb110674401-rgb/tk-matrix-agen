# TK矩阵系统 使用指南

> 版本: 2026-06-10 v9 | Git: 4733cd7
> P0稳定修复 + 代码清洁化 + 产品体验 + 文档索引
> 今日: 10 commits, 9废弃模块删除, 8模块集成, 7产品功能, 3DB表清理

---

## 目录

1. [系统架构](#1-系统架构)
2. [Agent 节点说明](#2-agent-节点说明)
3. [BullMQ 队列与 Worker](#3-bullmq-队列与-worker)
4. [Cron 定时任务](#4-cron-定时任务)
5. [数据表全景](#5-数据表全景)
6. [核心数据流](#6-核心数据流)
7. [设备生命周期](#7-设备生命周期)
8. [ChinaC全链路适配清单](#8-chinac全链路适配清单)
9. [新增模块](#9-新增模块)
10. [产品功能](#10-产品功能)
11. [跨平台兼容性规范](#11-跨平台兼容性规范)
12. [术语表](#12-术语表)
13. [文档索引](#13-文档索引)

---

## 1. 系统架构

```
┌─────────────────────────────────────────────────────────────────┐
│                        TK矩阵系统 v4                              │
│                  (PM2 7进程 + BullMQ 7队列)                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐   ┌──────────────┐   ┌────────────────────┐   │
│  │ Dashboard   │   │ CronScheduler│   │ Master Agent       │   │
│  │ :3099       │   │ 19 定时任务   │   │ pipeline / expand  │   │
│  └──────┬──────┘   └──────┬───────┘   └────────┬───────────┘   │
│         │                 │                     │               │
│         └────────┬────────┴──────────┬──────────┘               │
│                  │                   │                           │
│       ┌──────────▼──────────┐ ┌──────▼──────────────┐           │
│       │   BullMQ (Redis)    │ │  MySQL (连接池60/200)│           │
│       │   7 队列 + 重试/DLQ │ │  28 表               │           │
│       └──────────┬──────────┘ └─────────────────────┘           │
│                  │                                               │
│    ┌─────────────┼─────────────┬──────────┬──────────┐          │
│  ┌─▼──┐ ┌──────▼──┐ ┌──────▼──┐ ┌─────▼──┐ ┌─────▼──┐         │
│  │risk│ │nurture │ │ publish │ │script/v│ │outreach│          │
│  │Workr│ │Worker  │ │ Workr×2│ │ Worker │ │ Worker │          │
│  └────┘ └───┬────┘ └────┬───┘ └───┬────┘ └───┬────┘          │
│             │            │         │           │                │
│  ┌──────────▼────────────▼─────────▼───────────▼──────────┐    │
│  │         ChinaC (星界链) 云手机平台 — PlatformAdapter      │    │
│  │  chinac-api (管理API) | chinac-direct (直连Shell)       │    │
│  │  device-fresh (一键新机:RANDOM_SYSTEM_INFORM)           │    │
│  │  device-lifecycle (设备生命周期:跨平台)                  │    │
│  └──────────────────────────┬─────────────────────────────┘    │
│                             │                                    │
│  ┌──────────────────────────▼─────────────────────────────┐    │
│  │        5 台 ChinaC 云手机 (香港节点, 印尼SOCKS5代理)     │    │
│  │  cp-4a13~pt13 | v8镜像 | Android 13 | 720×1280        │    │
│  │  代理: 195.86.12.x:20000 (Bright Data xproxy-kni)      │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                 │
│  外部服务:                                                        │
│  ┌──────────┐ ┌───────────┐ ┌───────────┐ ┌────────────┐       │
│  │ Tikhub   │ │ xiaoma    │ │ Kling     │ │ DeepSeek   │       │
│  │ (封禁检测)│ │ (LLM+图片)│ │ (视频生成) │ │ (脚本生成)  │       │
│  └──────────┘ └───────────┘ └───────────┘ └────────────┘       │
└─────────────────────────────────────────────────────────────────┘
```

**运行时**:
- 进程管理: PM2 7进程 (ecosystem.config.js)
- 端口: Dashboard `:3099`，测试面板 `:3098`
- 并发控制: DeviceMutex (设备级) + LoginPhaseMutex (全局) + PublishPhaseMutex (全局)

---

## 2. Agent 节点说明

系统有 10 个逻辑 Agent，通过 BullMQ 队列协作：

| Agent | 职责 | 触发方式 | 核心输出 |
|------|------|------|------|
| **master** | 主控调度：pipeline 流水线 + task-expander 任务展开 | CronScheduler 定时 | 队列任务分发 |
| **script** | 脚本生成：LLM 写视频脚本 → persona 绑定 → 写库 | cron 02:00 + 手动 | videos/content_calendar |
| **video** | 视频/封面生成：封面→Kling AI视频→TTS配音→字幕→合成 | pipeline事件 | media文件 |
| **qa** | 内容质检：6维度评分(时长/分辨率/大小/字幕/CTA/内容) | pipeline事件 | qc_status |
| **nurture** | 养号：浏览/点赞/评论/关注/搜索，模拟真人行为 | cron 07:00/13:00/19:00 | behavior_logs |
| **publish** | 发布：StateMachine编排 → 设备互斥 → TikTok UI → 验证 | cron 14:00/16:00/18:00/21:00 | published |
| **verify** | 发布验证：Tikhub 视频数确认 (delay 30s) | publishWorker 入队 | confirmed/pending/api_failed |
| **risk** | 风控：每5分钟健康评分 + alert-engine 告警 | cron */5 | alert_logs |
| **cloudphone** | 设备管理：生命周期状态机 + 镜像重装 + 代理绑定 + 一键新机 | cron */5 lifecycle | vmos_devices |
| **outreach** | 引流：DM/关注等主动触达 (stage>=4 才跑) | cron 09:00 | leads + outreach_events |

### Agent 间协作模式

```
script ──(生成内容)──→ videos/content_calendar ──(pipeline)──→ publish
  │                       │
  │                video step: 封面→AI视频→TTS→字幕→合成
  │                qa step: 6维度质检(≥60分通过)
  │                       │
nurture ──(养号升温)──→ accounts.account_phase ──(门槛)──→ publish/outreach
risk ──(健康评分)──→ accounts.health_score ──(告警)──→ alert-engine
cloudphone ──(设备管理)──→ vmos_devices.lifecycle_state ──(可用性)──→ 所有操作
```

---

## 3. BullMQ 队列与 Worker

### 3.1 队列一览

| 队列名 | Worker | 并发 | 优先级 | 作用 |
|------|:---:|:---:|:---:|------|
| `tk-script` | tk-jobs | 5 | NORMAL | 脚本生成 |
| `tk-video` | tk-jobs | 3 | NORMAL | 封面/视频生成/质检 |
| `tk-publish` | tk-publish×2 | 3 | HIGH | 发布任务 |
| `tk-verify` | tk-publish | 2 | HIGH | Tikhub异步验证(delay 30s) |
| `tk-nurture` | tk-nurture | 1 | NORMAL | 养号(单并发=互斥) |
| `tk-outreach` | tk-outreach | 5 | LOW | 引流 |
| `tk-risk` | tk-risk | 1 | NORMAL | 风控巡检 |

### 3.2 PM2 进程映射

| 进程 | 挂载队列 | 实例数 |
|------|---------|:--:|
| tk-master | CronScheduler + Dashboard + Pipeline | 1 |
| tk-nurture | tk-nurture | 1 |
| tk-publish | tk-publish + tk-verify | 1 (通过DeviceMutex+PublishPhaseMutex保证互斥) |
| tk-outreach | tk-outreach | 1 |
| tk-risk | tk-risk | 1 |
| tk-jobs | tk-script + tk-video | 1 |

---

## 4. Cron 定时任务 (19个)

| 时间 | 名称 | 描述 | 执行 |
|------|------|------|------|
| 02:00 | script-gen | 视频脚本生成(每skill×3条, phase>=3天) | expandScriptGen → tk-script |
| 04:00 | video-gen-catchup | 视频生成兜底(pipeline事件丢失时catchup) | tk-video |
| 07:00 | nurture-morning | 养号(上午) | expandNurture → tk-nurture |
| 09:00 | outreach-start | 引流(stage>=4) | expandOutreach → tk-outreach |
| 10:00 | qa-catchup | 质检兜底 | tk-video |
| 13:00 | nurture-afternoon | 养号(下午) | expandNurture → tk-nurture |
| 14:00 | publish-1 | 发布第1批 | PublishScheduler → tk-publish |
| 16:00 | publish-2 | 发布第2批 | PublishScheduler → tk-publish |
| 18:00 | publish-3 | 发布第3批 | PublishScheduler → tk-publish |
| 19:00 | nurture-evening | 养号(晚间) | expandNurture → tk-nurture |
| 21:00 | publish-4 | 发布第4批(兜底) | PublishScheduler → tk-publish |
| 00:00 | stage-upgrade | 阶段自动升级 | upgradeStages |
| */5 | risk-patrol | 风控巡检 | alert-engine.patrol |
| */5 | lifecycle-sweep | 设备生命周期扫描 | device-lifecycle sweep |
| */30 | ban-patrol | 封禁巡检 | ban-detector + recovery |
| */6h | tiktok-data-sync | TikTok数据同步 | Tikhub API → video_stats |
| 23:59 | daily-report | 日报 | daily_reports |
| 周日23:59 | weekly-report | 周报 | daily_reports |
| 周日03:00 | script-perf-analysis | 脚本性能分析 | ScriptPerfAnalyzer |

### Feature Flags

| Flag | 默认 | 作用 |
|------|:--:|------|
| `CONTENT_MODE` | video | 内容模式: image(图文) / video(视频封面+AI视频+TTS+字幕+合成+质检) |
| `CLOUD_PLATFORM` | chinac | 云手机平台: chinac / vmos |
| `CHINAC_IMAGE_ID` | i-vu13vrsq56lzh544 | ChinaC镜像ID (v8) |
| `PUBLISH_EVENT_BUS` | true | 发布事件总线 |
| `VERIFY_ASYNC` | true | 异步Tikhub验证 |
| `PUBLISH_WINDOWS` | 14,16,18,21 | 发布窗口小时 |
| `IMAGE_CONCURRENCY` | 3 | 封面并发生成数 |
| `REVIEW_REQUIRED` | false | 发布前人工审核 (需Dashboard审批) |
| `LLM_MONTHLY_BUDGET_USD` | 100 | LLM月度成本上限，超80%告警/100%暂停 |
| `DINGTALK_WEBHOOK` | (空) | 钉钉告警通知 Webhook URL |
| `FEISHU_WEBHOOK` | (空) | 飞书告警通知 Webhook URL |

---

## 5. 数据表全景

### 5.1 账号域

#### `accounts` (26列)

| 关键列 | 作用 |
|------|------|
| account_id | 业务ID: TK-REAL-xxx / TK-CHINAC-xxx |
| tiktok_username | TikTok 用户名 |
| password | bcrypt加密 `enc:v1:...` |
| account_status | pending→nurturing→active→publishing / warning→banned |
| account_phase | new_0_3d→initial_4_7d→active_8_14d→mature_15d |
| persona_id | G-FOOD/G-GAMING/G-TRAVEL/G-PET/G-GENERAL/G-FUNNY/G-FASHION |
| health_score | 0-100 |

### 5.2 设备域

#### `vmos_devices` (31列) — 跨平台

| 关键列 | 作用 |
|------|------|
| chinac_phone_id | ChinaC设备ID (cp-xxx) |
| pad_code | VMOS设备码 (旧平台, 兼容) |
| platform | 'chinac' / 'vmos' |
| lifecycle_state | pending→detected→reinstalling→installed→warming→warmed→logging_in→online |
| proxy_ip / proxy_user / proxy_pass | SOCKS5代理 (Bright Data) |
| proxy_bound_at | 代理绑定时间 |
| bound_account_id | FK→accounts.id |

**当前设备绑定 (2026-06-07)**:

| 设备 | ChinaC ID | 账号ID | Persona | Phase |
|------|-----------|:--:|------|------|
| 001 A2606020001 | cp-4a13vrsq52ffv30e | 17 | G-FOOD | new_0_3d |
| 002 A2606020002 | cp-6413vrsq52ffv31q | 18 | G-GAMING | new_0_3d |
| 003 A2606020003 | cp-so13vrsq52ffv322 | 19 | G-TRAVEL | new_0_3d |
| 004 A2606020004 | cp-6213vrsq52ffv33d | 20 | G-PET | new_0_3d |
| 005 A2606020005 | cp-pt13vrsq52ffv34o | 21 | G-GENERAL | new_0_3d |

> 全部 `warmed` 状态，等雅加达22:00登录。代理已绑定 ✅

### 5.3 内容域

#### `videos` (20列)

| 关键列 | 作用 |
|------|------|
| video_id | vid-{ts}-{rand6} |
| content_type | image / **video** (支持双模式) |
| content_status | script_generated→qa_passed→publishing→published / publish_failed / video_generated |
| script_json | LLM输出: {scriptText, caption, hashtags, hooks, visualCues, durationEstimate} |
| video_path / cover_path | 本地文件路径 |

**视频模式状态流转**:

```
ScriptGenerator (mode=video)
  → INSERT content_status='qa_passed', content_type='video'
    → Pipeline.createJob(videoId, videoMode=true)
      → steps: ['image', 'video', 'qa', 'publish']
        │
        ├─ image step → generate_images_only (封面图)
        ├─ video step → generate_video_assets (封面→AI视频→TTS→字幕→合成)
        ├─ qa step → qa_check_single (6维度质检, ≥60分通过)
        └─ publish step → StateMachine.executePublish
```

### 5.4 行为/风控/运营域

同上版本文档，无重大变更。

---

## 6. 核心数据流

### 6.1 内容生产 → 发布 (视频模式)

```
02:00 CronScheduler
  │
  ├─→ expandScriptGen(scriptsPerSkill=3, mode='video')
  │     └─→ Queue: tk-script
  │           └─→ ScriptGenerator.generateBatch()
  │                 ├─→ LLM生成: scriptText + visualCues + caption
  │                 ├─→ QA质检(Opus 4.7): score≥70 + safety=true
  │                 ├─→ INSERT videos (content_type='video', status='qa_passed')
  │                 └─→ Pipeline.createJob(videoId, videoMode=true)
  │                       └─→ steps:['image','video','qa','publish']
  │
  ├─ image step (pipeline事件驱动)
  │     └─→ Queue: tk-video { action:'generate_images_only' }
  │           ├─→ generateImage(xiaoma DALL-E / NanoBanana)
  │           ├─→ UPDATE videos SET cover_path
  │           └─→ completeStep → advanceStep('video')
  │
  ├─ video step (pipeline事件驱动)
  │     └─→ Queue: tk-video { action:'generate_video_assets' }
  │           ├─→ generateExtendedVideo(frame→Kling 10s段→合成)
  │           ├─→ TTS配音 (scriptText → ElevenLabs/Edge)
  │           ├─→ SRT字幕生成 (按句子拆分)
  │           ├─→ FFmpeg合成 (视频+配音+BGM+字幕)
  │           └─→ completeStep → advanceStep('qa')
  │
  ├─ qa step (pipeline事件驱动)
  │     └─→ Queue: tk-video { action:'qa_check_single' }
  │           ├─→ 6维度质检 (时长/分辨率/大小/字幕/CTA/内容)
  │           ├─→ score≥60 → qa_passed → advanceStep('publish')
  │           └─→ score<60 → qa_failed → pipeline重试
  │
  ├─ 04:00 video-gen-catchup (兜底)
  │     拾取pipeline事件丢失但cover_path已生成的视频
  │
  └─ 10:00 qa-catchup (兜底)
        拾取video_generated但未质检的视频

14:00/16:00/18:00/21:00 CronScheduler
  │
  └─→ PublishScheduler.dispatch()
        ├─→ getEligibleVideos (qa_passed + account_phase≥3 + device online)
        ├─→ 每窗口每账号只发1条
        └─→ StateMachine.executePublish
              ├─→ tryAcquire: qa_passed→publishing
              ├─→ MediaUploader (ChinaC: CPFS→distributeFile→MediaScan)
              ├─→ PublishAgent.publish (6步ADB坐标)
              ├─→ VERIFY队列 (delay 30s)
              └─→ confirmed/pending/api_failed
```

### 6.2 养号 → 阶段升级

同上一版本，核心链路未变。唯一变化：搜索等操作中的 `execADB` 已改为跨平台的 `execShellFast`。

### 6.3 风控 → 封禁恢复 (ChinaC新版)

```
*/30 CronScheduler
  │
  └─→ BanRecoveryOrchestrator
        ├─→ ban-detector: Tikhub userCheck(username) → isBanned?
        ├─→ account-replacer: 替换被封账号
        │     └─→ 事务: unbind→pickFromPool→rebind→new_0_3d
        └─→ device-refresher.fullRefresh (ChinaC路径):
              ├─→ getChinacFingerprint (describeCloudPhone)
              ├─→ refreshChinacIdentity (RANDOM_SYSTEM_INFORM full)
              ├─→ chinacApi.rebootCloudPhone (60s等待)
              └─→ switchChinacProxy (SET_VPN)
```

---

## 7. 设备生命周期

```
ChinaC: pending → detected → reinstalling → installed → warming → warmed → logging_in → online
VMOS:   pending → detected → installing → installed → warming → warmed → logging_in → online

每5分钟 lifecycle-sweep 推进:
  detected: 检查镜像(v8) → 非v8则reinstallCloudPhone
            → doFreshConfig (locale/timezone/GPS/DNS)
            → bindDeviceProxy (SET_VPN)
  reinstalling: 等待重装完成 → detected
  installed → warming: 启动快速预热(清理后台→启动TK→滑动浏览)
  warming → warmed: 预热完成 (30min游客浏览)
  warmed → logging_in: 雅加达22:00-02:00窗口 + 设备在线 → loginByAccountId
  logging_in → online: 登录成功
```

> 当前5台设备状态: **warmed** — 预热完成，等登录窗口

---

## 8. ChinaC全链路适配清单

### 8.1 已适配模块 (24/24)

| # | 模块 | 文件 | VMOS原方案 | ChinaC方案 |
|---|------|------|----------|----------|
| 1 | 设备管理 | device-lifecycle.ts | VMOS API | chinac-api + describeCloudPhone |
| 2 | 触控操作 | touch-automation.ts | VMOS simulateClick | ADB input tap/swipe + PlatformAdapter |
| 3 | 登录自动化 | login-automation.ts | VMOS execADB | execShellFast (跨平台) |
| 4 | 养号执行 | action-executor.ts | VMOS API | PlatformAdapter |
| 5 | 会话管理 | session-vault.ts | VMOS API | PlatformAdapter |
| 6 | 脚本生成 | script-generator.ts | content_type='image' | image/video双模式 + CONTENT_MODE |
| 7 | 封面生成 | video-agent.ts | NanoBanana/Clash | xiaoma DALL-E + NanoBanana |
| 8 | AI视频 | video-agent.ts | Kling/Grok | Kling/Grok (不变) |
| 9 | TTS配音 | tts-client.ts | ElevenLabs/Edge | ElevenLabs/Edge (不变) |
| 10 | 字幕合成 | jobs.worker.ts | — | SRT生成 + FFmpeg compose |
| 11 | 视频质检 | qa-agent.ts | — | 6维度 ffprobe + 逻辑检查 |
| 12 | 媒体上传 | media-uploader.ts | VMOS uploadFile+push | CPFS上传→distributeFile→MediaScan |
| 13 | 发布执行 | publish-agent.ts | VMOS API | PlatformAdapter |
| 14 | 发布调度 | publish-scheduler.ts | 纯DB | 纯DB (不变) |
| 15 | 搜索(回车) | searcher.ts | VMOS execADB | execShellFast |
| 16 | 引流(DM) | dm-engine.ts | VMOS execADB | execShellFast |
| 17 | 引流(粉) | fan-scraper.ts | VMOS execADB | execShellFast |
| 18 | 引流(关) | follow-engine.ts | VMOS execADB | execShellFast |
| 19 | 登录检测 | login-detector.ts | VMOS execADB | PlatformAdapter |
| 20 | 设备恢复 | dashboard/recovery.ts | VMOS powerOn | ChinaC reboot + PlatformAdapter |
| 21 | 一键新机 | device-fresh.ts | VMOS replacePad | RANDOM_SYSTEM_INFORM |
| 22 | 设备刷新 | device-refresher.ts | VMOS replacePad | refreshChinacIdentity |
| 23 | 代理切换 | device-fresh.ts | VMOS smartIp | SET_VPN Shell命令 |
| 24 | 设备绑定 | device-binder.ts | VMOS createMoneyOrder | DB直接绑定 |

### 8.2 Pipeline 步骤 (视频模式)

```
image → generate_images_only    (封面图)
video → generate_video_assets   (AI视频+TTS+字幕+合成)
qa    → qa_check_single         (6维度质检)
publish → publish               (发布)
```

---

## 12. 术语表

| 术语 | 含义 |
|------|------|
| **chinac_phone_id** | ChinaC设备唯一标识 (cp-4a13vrsq52ffv30e) |
| **pad_code** | VMOS设备码 (旧平台, 向下兼容) |
| **trill** | 印尼TikTok包名 `com.ss.android.ugc.trill` |
| **persona** | 账号人设: G-FOOD/GAMING/TRAVEL/PET/GENERAL/FUNNY/FASHION |
| **v8镜像** | Stock A13 + id-ID + 禁用输入法 + 无预装TikTok |
| **SET_VPN** | ChinaC代理绑定Shell命令 (Sock5→redsocks自动管理) |
| **RANDOM_SYSTEM_INFORM** | ChinaC设备指纹随机化API |
| **CPFS** | ChinaC云文件存储 (上传→FileId→distributeFile→设备) |
| **content_type** | image(图文) / video(视频封面+AI视频+TTS+字幕+质检) |
| **CONTENT_MODE** | 全局内容模式 env: image / video |
| **PlatformAdapter** | 平台抽象层，18方法VMOS/ChinaC双端实现 |
| **COALESCE** | SQL跨平台设备ID兼容模式: COALESCE(chinac_phone_id, pad_code) |

---

## 9. 新增模块 (2026-06-10)

| 模块 | 文件 | 功能 | 状态 |
|------|------|------|:--:|
| 告警通知 | `lib/alert-notifier.ts` | 钉钉/飞书 Webhook 推送 | ✅ 已接入 alert-engine |
| 素材去重 | `lib/media-dedup.ts` | SimHash文本 + pHash感知哈希图片 | ✅ 已接入 ScriptGenerator |
| 弹窗识别 | `agents/session/popup-handler.ts` | Vision LLM 截图分析+自动处置 | 🟡 静默接入 nurture/publish |
| Bio编辑 | `agents/account/profile/bio-editor.ts` | ADB 编辑 TikTok 个人资料 | 🟡 静默接入 login |
| 成本熔断 | `lib/cost-logger.ts` | checkBudget() 月预算门控 | ✅ 已接入 ScriptGenerator |
| Pipeline DLQ | `agents/master/pipeline.ts` | failStep 失败保留 Redis 30天 | ✅ 已接入 |
| Cron保护 | `agents/master/scheduler/task-expander.ts` | Redis SETNX 防重入 | ✅ 已接入 |
| Mutex TTL | `publish-phase-mutex.ts` `login-phase-mutex.ts` | Redis SET NX EX 300s | ✅ 已接入 |

## 10. 产品功能 (2026-06-10)

| 功能 | 接口 | 说明 |
|------|------|------|
| 危险操作确认弹窗 | Dashboard前端 | 一键新机/解绑/重启/封禁恢复/手动发布 5处二次确认 |
| 一键暂停/恢复 | `POST /api/action` | global_pause/global_resume + 状态轮询 |
| 发布诊断 | `GET /api/diagnose/publish` | 7项检查: 队列/设备/内容/DLQ/暂停/窗口/今日发布 |
| 设备截图 | `GET /api/devices/screenshot` | 实时截图 + base64 返回 |
| 账号导入预览 | `POST /api/import/preview` | CSV解析+重复检测+分步确认 |
| 人工审核 | `GET /api/review/queue` | REVIEW_REQUIRED=true 时启用 |
| 设备一致性检测 | nurture前置检查 | dumpsys 检查 TikTok 前台状态 |

## 11. 跨平台兼容性

> 详细规范见 `docs/PLATFORM-COMPATIBILITY.md`

### 平台路由
```
CLOUD_PLATFORM=chinac (默认) → ChinaC API + Shell
CLOUD_PLATFORM=vmos           → VMOS Cloud API
```

### SQL 铁律
1. SELECT 设备ID: `COALESCE(chinac_phone_id, pad_code) AS device_id`
2. WHERE 设备ID: `(chinac_phone_id = ? OR pad_code = ?)`
3. 动态ID字段: `adapter.platform === 'chinac' ? 'chinac_phone_id' : 'pad_code'`

### 新增平台检查清单 (16项)
见 `docs/PLATFORM-COMPATIBILITY.md` 第八章

---

_更新: 2026-06-10 19:30 GMT+8 | Git: 4733cd7_

---

## 13. 文档索引

| 文档 | 用途 |
|------|------|
| [docs/INDEX.md](./docs/INDEX.md) | 150+文档统一导航入口 |
| [docs/OPERATIONS.md](./docs/OPERATIONS.md) | 运维手册: 启动/检查/排障/监控 |
| [docs/HANDOVER-2026-06-10.md](./docs/HANDOVER-2026-06-10.md) | 今日完整交接 |
| [docs/TODO.md](./docs/TODO.md) | 遗留问题追踪 |
| [CODE-INDEX.md](./CODE-INDEX.md) | 92文件逐函数索引 (V4 Pro生成) |
| [docs/chinac-api-complete-mapping.md](./docs/chinac-api-complete-mapping.md) | ChinaC 136 API 映射 |
| [docs/PLATFORM-COMPATIBILITY.md](./docs/PLATFORM-COMPATIBILITY.md) | 跨平台兼容性规范 |
| [docs/function-checklist.md](./docs/function-checklist.md) | 功能完备检查表 |
