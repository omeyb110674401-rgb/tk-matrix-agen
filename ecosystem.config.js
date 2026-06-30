/**
 * PM2 进程守护配置 — 多进程Worker隔离
 *
 * 架构: 1主控 + 6Worker + 1Bridge(可选) = 7-8进程
 *   tk-master   — 主调度器 + Cron + Dashboard (1实例)
 *   tk-nurture  — 养号Worker (1实例)
 *   tk-publish  — 发布Worker (1实例)
 *   tk-outreach — 引流Worker (1实例)
 *   tk-risk     — 风控Worker (1实例, 每5分钟)
 *   tk-jobs     — 通用Worker script/video (1实例)
 *   tk-bridge   — SOCKS5h Bridge (可选, 仅当 BRIGHTDATA_SOCKS5_USER 配置时)
 *
 * 用法:
 *   pm2 start ecosystem.config.js          # 全部启动
 *   pm2 start ecosystem.config.js --only tk-bridge   # 仅Bridge
 *   pm2 status                             # 状态
 *   pm2 logs                               # 日志
 *   pm2 restart all                        # 全部重启
 */
module.exports = {
  apps: [
    // ====== 主控 (调度器 + Cron + Dashboard + Alert) ======
    {
      name: 'tk-master',
      script: 'dist/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 5000,
      min_uptime: '30s',
      max_memory_restart: '1024M',
      error_file: 'logs/master-error.log',
      out_file: 'logs/master-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        MASTER_ONLY: 'true',
        MYSQL_POOL_SIZE: '15',  // PM2 5进程共享 MySQL, 各进程小池
      },
    },

    // ====== 养号 Worker ======
    {
      name: 'tk-nurture',
      script: 'dist/workers/nurture.worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '30s',
      max_memory_restart: '1500M',
      error_file: 'logs/nurture-error.log',
      out_file: 'logs/nurture-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        NURTURE_CONCURRENCY: '5',
        NURTURE_MIN_COOLDOWN_MS: '120000',
        MYSQL_POOL_SIZE: '12',
      },
    },

    // ====== 发布 Worker (1实例, 通过DeviceMutex+PublishPhaseMutex保证互斥) =======
    {
      name: 'tk-publish',
      script: 'dist/workers/publish.worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '30s',
      max_memory_restart: '1024M',
      error_file: 'logs/publish-error.log',
      out_file: 'logs/publish-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        PUBLISH_CONCURRENCY: '5',
        MYSQL_POOL_SIZE: '12',
      },
    },

    // ====== 引流 Worker ======
    {
      name: 'tk-outreach',
      script: 'dist/workers/outreach.worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '30s',
      max_memory_restart: '512M',
      error_file: 'logs/outreach-error.log',
      out_file: 'logs/outreach-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: { NODE_ENV: 'production', MYSQL_POOL_SIZE: '8' },
    },

    // ====== 风控 Worker (健康评分+告警) ======
    {
      name: 'tk-risk',
      script: 'dist/workers/risk.worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '30s',
      max_memory_restart: '512M',
      error_file: 'logs/risk-error.log',
      out_file: 'logs/risk-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: { NODE_ENV: 'production', MYSQL_POOL_SIZE: '8' },
    },

    // ====== 通用 Worker (script+video) ======
    {
      name: 'tk-jobs',
      script: 'dist/workers/jobs.worker.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 10,
      restart_delay: 3000,
      min_uptime: '30s',
      max_memory_restart: '1024M',
      error_file: 'logs/jobs-error.log',
      out_file: 'logs/jobs-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: { NODE_ENV: 'production', MYSQL_POOL_SIZE: '8' },
    },

    // ====== SOCKS5h Bridge (可选, 海外VPS部署时) ======
    {
      name: 'tk-bridge',
      script: 'dist/services/proxy/socks5h-bridge-server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_restarts: 5,
      restart_delay: 3000,
      min_uptime: '10s',
      max_memory_restart: '256M',
      error_file: 'logs/bridge-error.log',
      out_file: 'logs/bridge-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        BRIDGE_LISTEN_PORT: '1080',
        BRIDGE_LISTEN_HOST: '0.0.0.0',
      },
    },
  ],
};
