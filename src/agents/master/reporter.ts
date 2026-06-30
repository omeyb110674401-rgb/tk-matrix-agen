/**
 * 主控报表 + CLI 仪表盘
 * W6D4
 */
import { getPool } from '../../lib/database';
import { MasterAgent, AgentHeartbeat } from './index';
import logger from '../../lib/logger';

export interface SystemReport {
  generatedAt: Date;
  agents: Array<{ id: string; status: string; uptime: number }>;
  accounts: {
    total: number;
    active: number;
    nurturing: number;
    banned: number;
    backup: number;
  };
  dailyStats: {
    videosPublished: number;
    followersGained: number;
    dmsSent: number;
    nurtureSessions: number;
  };
}

export class Reporter {
  private master: MasterAgent;

  constructor(master: MasterAgent) { this.master = master; }

  async generateReport(): Promise<SystemReport> {
    const pool = getPool();
    const agentStatuses = this.master.getAllAgentStatus();

    // 账号统计
    const [acctStats] = await pool.execute(
      `SELECT status, COUNT(*) as cnt FROM accounts GROUP BY status`,
    ) as any;
    const statusMap: Record<string, number> = {};
    (acctStats as any[]).forEach((r: any) => statusMap[r.status] = r.cnt || 0);

    // 今日统计
    const [daily] = await pool.execute(
      `SELECT
         COUNT(CASE WHEN status='published' THEN 1 END) as videosPublished,
         COUNT(CASE WHEN event_type='follow' THEN 1 END) as followersGained,
         COUNT(CASE WHEN event_type='dm_sent' THEN 1 END) as dmsSent
       FROM (SELECT status FROM content_calendar WHERE DATE(scheduled_time)=CURDATE()) c,
            (SELECT event_type FROM outreach_events WHERE DATE(created_at)=CURDATE()) o`,
    ) as any;

    return {
      generatedAt: new Date(),
      agents: agentStatuses.map(a => ({ id: a.agentId, status: a.status, uptime: a.uptime })),
      accounts: {
        total: Object.values(statusMap).reduce((a, b) => a + b, 0),
        active: statusMap.active || 0,
        nurturing: statusMap.nurturing || 0,
        banned: statusMap.banned || 0,
        backup: statusMap.backup || 0,
      },
      dailyStats: {
        videosPublished: daily?.[0]?.videosPublished || 0,
        followersGained: daily?.[0]?.followersGained || 0,
        dmsSent: daily?.[0]?.dmsSent || 0,
        nurtureSessions: 0,
      },
    };
  }
}

/** CLI 仪表盘 */
export class Dashboard {
  static async print(report: SystemReport): Promise<void> {
    const line = '═'.repeat(60);
    console.log(`\n${line}`);
    console.log(`  📊 TK矩阵系统 — ${report.generatedAt.toISOString().split('T')[0]}`);
    console.log(`${line}`);

    // Agent 状态
    console.log('  🤖 Agent:');
    report.agents.forEach(a => {
      const icon = a.status === 'online' ? '🟢' : a.status === 'degraded' ? '🟡' : '🔴';
      console.log(`    ${icon} ${a.id.padEnd(12)} ${a.status.padEnd(10)} ${Math.round(a.uptime / 60)}min`);
    });

    // 账号统计
    const a = report.accounts;
    console.log(`\n  👤 账号: 总计${a.total} | 活跃${a.active} | 养号${a.nurturing} | 封号${a.banned} | 备用${a.backup}`);

    // 今日数据
    const d = report.dailyStats;
    console.log(`  📈 今日: 发布${d.videosPublished} | 引关${d.followersGained} | 私信${d.dmsSent}`);
    console.log(`${line}\n`);
  }
}
