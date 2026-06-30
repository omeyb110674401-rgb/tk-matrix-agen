# TK矩阵 Agent 系统

ELUCKYGAME TikTok 矩阵自动化运营系统 — 养号·脚本·视频·发布·风控 全链路

## 架构

```
PM2 7进程 + BullMQ 7队列 + MySQL 8 + Redis 8
├── tk-master      Cron调度(19任务) + Pipeline + Dashboard(:3099)
├── tk-nurture     养号Worker (浏览/点赞/评论/关注)
├── tk-publish×2   发布Worker (StateMachine + Tikhub验证)
├── tk-outreach    引流Worker (DM/关注)
├── tk-risk        风控Worker (健康评分 + 告警)
└── tk-jobs        通用Worker (脚本 + 封面 + AI视频 + TTS + 字幕 + 质检)
        │
        └── ChinaC 星界链云手机 (5台, v8镜像, Android 13, 720×1280, 印尼SOCKS5)
```

## 快速开始

### 环境要求

Node.js v24+ | MySQL 8 | Redis 8 | FFmpeg | npm i -g pm2

> 或直接使用 **Docker** — 无需手动安装任何环境

### 基础服务安装 (Windows)

不使用 Docker 时，需手动安装 MySQL 和 Redis。

#### MySQL 8.4 安装

1. 下载 MySQL Installer: https://dev.mysql.com/downloads/installer/
2. 选择 `MySQL Server 8.4`，Developer Default 安装
3. 配置时选择 `Use Legacy Authentication Method`
4. 设置 root 密码（本项目默认空密码，可通过 `.env` 的 `MYSQL_PASSWORD` 配置）
5. 安装完成后服务名 `MySQL84`，开机自启

```powershell
# 检查服务状态
Get-Service MySQL84

# 手动启动/停止/重启
Start-Service MySQL84
Restart-Service MySQL84

# 创建数据库（首次）
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -e "CREATE DATABASE IF NOT EXISTS tk_matrix DEFAULT CHARSET utf8mb4;"

# 导入初始表结构
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root tk_matrix < scripts/init_db_full.sql
```

#### Redis 8.6 安装

1. 下载 Windows 版: https://github.com/tporadowski/redis/releases
2. 解压到 `D:\Redis-8.6.3-Windows-x64-cygwin-with-Service`
3. 管理员终端安装为 Windows 服务:

```powershell
cd D:\Redis-8.6.3-Windows-x64-cygwin-with-Service
.\redis-server.exe --service-install --service-name Redis
Start-Service Redis

# 验证
.\redis-cli.exe ping
# 应返回: PONG
```

```powershell
# 检查服务状态
Get-Service Redis
```

### 部署

#### Docker 部署（推荐，一键启动）

```bash
# 0. 安装 Docker Desktop
#    https://www.docker.com/products/docker-desktop

# 1. 创建环境变量文件
cp .env.example .env
#    编辑 .env 填入 ChinaC 密钥（其他变量自动从 .env 读取）

# 2. 一键启动（自动拉取 MySQL + Redis，初始化数据库，编译并启动 App）
docker compose up -d

# 3. 打开 http://localhost:3099 → 首次访问设置管理密码
```

#### 手动部署

```bash
# 0. 确保 MySQL 和 Redis 已启动（见上方「基础服务安装」）
#    Windows: Get-Service MySQL84,Redis 确认状态均为 Running

# 1. 安装运行时依赖
npm install --production

# 2. 创建并编辑环境变量 — 填入你自己的 ChinaC API 密钥
cp .env.example .env

# 3. 导入完整数据库 (自动建库+28张表)
mysql -u root -p < scripts/init_db_full.sql

# 4. 启动全部服务
pm2 start ecosystem.config.js

# 5. 打开操作面板 → http://localhost:3099
#    首次访问会提示设置管理密码
```

### 首次使用 — 录入你自己购买的设备和账号

部署完成后数据库是空的，三步录入：

**① 设备（自动）**

系统每5分钟自动从 ChinaC 发现云手机，写入 `vmos_devices` 表。
也可手动触发：Dashboard → 设备管理 → 点击"同步设备"。

**② 代理（Dashboard 上传 CSV）**

Dashboard → 账号管理 → 上传代理 CSV。只需代理信息，系统自动按设备顺序分配：

```csv
proxy_ip,proxy_user,proxy_pass
195.86.12.103:20001,代理用户名,代理密码
195.86.12.178:20000,代理用户名2,代理密码2
```

上传后自动写入设备并触发代理绑定。

**③ 账号（Dashboard 上传 CSV）**

Dashboard → 账号管理 → 拖拽 CSV 上传。模板见 `docs/templates/accounts-template.csv`：

```csv
username,password,email,phone,account_type,skill_type
new_user_001,password123,user001@example.com,+62812345678,content,G-FOOD
```

| 字段 | 必填 | 说明 |
|------|:--:|------|
| `username` | ✅ | TikTok 用户名，与已有账号重复则跳过 |
| `password` | ✅ | 明文密码，入库自动 AES-GCM 加密 |
| `email` | — | 邮箱，重复会被跳过 |
| `phone` | — | 手机号，7-20位数字/+号 |
| `account_type` | — | `content` 内容号 / `outreach` 引流号 / `backup` 备用号 |
| `skill_type` | — | persona标签：G-FOOD/G-GAMING/G-TRAVEL/G-PET/G-GENERAL |

> **导入流程**：解析 → 校验(username+password必填/phone格式/email格式) → 去重(同username或同email跳过) → 事务批量插入 → 自动生成头像
>
> **常见失败**：全部跳过=username/email重复 | 格式失败=phone含字母(如Excel科学计数法 `6.28E+12`) | 失败原因`[object Object]`=旧版bug已在v8.1修复

导入后系统自动加密密码，按 persona 匹配到设备。

### 环境变量

| 变量 | 必须 | 说明 |
|------|:--:|------|
| `CLOUD_PLATFORM` | ✅ | `chinac` |
| `CHINAC_ACCESS_KEY_ID` | ✅ | ChinaC API Key ID — 星界链控制台 → AccessKey管理 |
| `CHINAC_ACCESS_KEY_SECRET` | ✅ | ChinaC API Key Secret — 同上 |
| `CHINAC_REGION` | ✅ | 区域 — 控制台查看云手机所在地域，默认 `cn-hk-cloudphone-4` |
| `CHINAC_IMAGE_ID` | ✅ | 镜像ID — 控制台 → 镜像管理 → 自定义镜像列表复制。当前v8示例: `i-vu13vrsq56lzh544` |
| `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE` | ✅ | 数据库 |
| `REDIS_HOST/PORT` | ✅ | Redis |
| `CONTENT_MODE` | — | `video` (默认) / `image` (图文) |
| `DEEPSEEK_API_KEY` | — | 脚本生成 LLM |
| `XIAOMA_API_KEY` | — | 图片生成 (DALL-E) |
| `KLING_ACCESS_KEY` | — | AI视频生成 |
| `ELEVENLABS_API_KEY` | — | TTS配音 (缺则回退edge-tts) |
| `TIKHUB_API_KEY` | — | TikTok数据/封禁检测 |
| `DASHBOARD_PORT` | — | 默认 `3099` |

## Cron 调度

```
02:00  脚本生成 (LLM → QA质检 → pipeline)
04:00  视频兜底 (pipeline事件丢失时补生成)
07:00  养号(上午)
09:00  引流
10:00  质检兜底
13:00  养号(下午)
14:00  发布第1批
16:00  发布第2批
18:00  发布第3批
19:00  养号(晚间)
21:00  发布第4批(兜底)
00:00  阶段自动升级
*/5   风控巡检 + 设备生命周期扫描
*/30  封禁巡检
23:59  日报/周报
```

## 内容流水线 (视频模式)

```
脚本生成 (02:00)
  → 封面生成 (pipeline: image step)
  → AI视频 (pipeline: video step)  Kling图生视频 → TTS配音 → SRT字幕 → FFmpeg合成
  → 质检 (pipeline: qa step)      6维度: 时长/分辨率/大小/字幕/CTA/内容
  → 发布 (pipeline: publish step)  StateMachine → ChinaC设备 → Tikhub验证
```

## 设备生命周期

```
pending → detected → reinstalling → installed → warming → warmed → logging_in → online
                                                  (30min游客浏览)  (等22:00窗口)  (登录TikTok)
```

## 文档

| 文档 | 说明 |
|------|------|
| `SYSTEM-GUIDE.md` | 系统完整使用指南 (v6) |
| `docs/HANDOVER-2026-06-07.md` | 当前交接文档 |
| `docs/CHINAC-DEPLOY-FLOW-V2.md` | ChinaC部署流程 |
| `docs/OPERATIONS.md` | 运维操作手册 |
| `docs/function-checklist.md` | 功能清单 |

## 项目结构

```
src/
├── agents/
│   ├── cloudphone/    设备管理 (chinac-api, 生命周期, 触控, 一键新机)
│   ├── script/        脚本生成 (LLM + QA)
│   ├── video/         视频制作 (封面+AI视频+合成)
│   ├── qa/            内容质检 (6维度)
│   ├── nurture/       养号行为
│   ├── publish/       发布执行 (TikTok UI)
│   ├── session/       登录+会话
│   ├── risk/          健康评分
│   ├── ban-recovery/  封禁恢复
│   ├── master/        主控调度 (pipeline + cron)
│   └── account/       账号管理
├── services/
│   ├── media/         媒体 (图片/视频/TTS/上传)
│   ├── publish/       发布 (状态机/调度/事件总线)
│   └── outreach/      引流
├── workers/           PM2 Worker入口
├── lib/               基础设施 (DB/Redis/队列/日志)
├── dashboard/         Web操作面板 (:3099)
└── config/            坐标/设备属性
```

## 查看日志与排障

```bash
# 实时查看主控日志
pm2 logs tk-master

# 查看最近50行
pm2 logs tk-master --lines 50 --nostream

# 各Worker日志
pm2 logs tk-nurture
pm2 logs tk-publish
pm2 logs tk-jobs

# 全部日志
pm2 logs
```

### 常见问题

| 问题 | 可能原因 | 排查方法 |
|------|------|------|
| 设备名为空 | ChinaC设备用 chinac_phone_id 标识 | 检查 Dashboard 设备表应显示 cp-xxx 格式 |
| 代理未生效 | 生命周期 sweep 每5分钟才触发 | 等5分钟，或 Dashboard → 手动点同步设备 |
| bcrypt 编译失败 | 缺少 C++ 编译工具 | `apt install build-essential` 或 `npm install` 替代 `--production` |
| Dashboard 打不开 | PM2 进程未启动或端口占用 | `pm2 status` 确认7个进程 online，检查防火墙 |
| 设备不出现 | ChinaC API 密钥不对或区域不匹配 | `pm2 logs tk-master` 查看 lifecycle sweep 日志 |
| 账号导入了但没绑定设备 | 设备未在线或未 sync | Dashboard → 设备管理 → 同步设备 → 一键自动绑定
