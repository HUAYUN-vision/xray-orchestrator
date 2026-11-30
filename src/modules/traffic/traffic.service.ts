import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppConfigService } from '../../config/app-config.service';
import type { ServerWithKey } from '../../database/repositories/servers.repository';
import { ServersRepository } from '../../database/repositories/servers.repository';
import { TrafficRepository } from '../../database/repositories/traffic.repository';
import { XrayService } from '../xray/xray.service';
import { moscowDay, parseUserTraffic } from './user-traffic';

/**
 * Pulls per-key traffic counters from enabled nodes and stores them by day (D31).
 * A node that fails does not stop the others. Production resets the node counters
 * in the same request. A local run does not, so the counters stay on the node (D33).
 */
@Injectable()
export class TrafficService {
  private readonly logger = new Logger(TrafficService.name);
  private polling = false;

  constructor(
    private readonly config: AppConfigService,
    private readonly servers: ServersRepository,
    private readonly traffic: TrafficRepository,
    private readonly xray: XrayService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'traffic-poll' })
  async pollAll(now = new Date()): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const day = moscowDay(now);
      const servers = await this.servers.findEnabled();
      for (const server of servers) {
        try {
          await this.pollServer(server, day);
        } catch (err) {
          this.logger.warn(`Traffic ${server.code} failed: ${String(err)}`);
        }
      }
    } finally {
      this.polling = false;
    }
  }

  private async pollServer(server: ServerWithKey, day: string): Promise<void> {
    const reset = this.config.isProduction;
    const raw = await this.xray.queryUserTraffic(server, reset);
    const rows = parseUserTraffic(raw).map((row) => ({
      keyId: row.id,
      upLink: row.uplink,
      downLink: row.downlink,
    }));
    if (rows.length === 0) return;
    const stored = reset
      ? await this.traffic.add(server.id, day, rows)
      : await this.traffic.addCumulative(server.id, day, rows);
    if (reset && stored < rows.length) {
      this.logger.warn(
        `Traffic ${server.code}: stored ${stored} of ${rows.length} key(s); the rest are unknown or deleted`,
      );
    }
  }
}
