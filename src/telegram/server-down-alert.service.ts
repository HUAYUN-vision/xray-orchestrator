import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppConfigService } from '../config/app-config.service';
import type { ServerWithKey } from '../database/repositories/servers.repository';
import { ServersRepository } from '../database/repositories/servers.repository';
import { UsersRepository } from '../database/repositories/users.repository';
import { I18nService } from '../i18n/i18n.service';
import { formatSubscriptionExpiry } from '../modules/subscription/subscription-page';
import type { AppBot } from './bot-context';
import { BOT } from './telegram.constants';

/**
 * Tells admins that an enabled server has been silent long enough (D51).
 * The same interval is the wait before the first message and the gap before each repeat.
 * A node answer or an admin disable clears the columns, and this cron goes quiet.
 * There is no separate "the server is back" message.
 */
@Injectable()
export class ServerDownAlertService {
  private readonly logger = new Logger(ServerDownAlertService.name);
  private running = false;

  constructor(
    @Inject(BOT) private readonly bot: AppBot,
    private readonly config: AppConfigService,
    private readonly servers: ServersRepository,
    private readonly users: UsersRepository,
    private readonly i18n: I18nService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'server-down-alert' })
  async alert(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const minutes = this.config.get('SERVER_UNREACHABLE_ALERT_MINUTES');
      const olderThan = new Date(Date.now() - minutes * 60_000);
      const due = await this.servers.findUnreachableForAlert(olderThan);
      for (const server of due) {
        await this.notify(server, minutes);
        await this.markAlerted(server.host);
      }
      return due.length;
    } finally {
      this.running = false;
    }
  }

  /** One failed chat does not stop the others. The mark is written by the caller after this returns. */
  private async notify(server: ServerWithKey, minutes: number): Promise<void> {
    if (!server.unreachableSince) return;
    const admins = await this.users.findByIds(this.config.get('ADMIN_USER_IDS'));
    for (const admin of admins) {
      const locale = this.i18n.resolve(admin.language ?? undefined);
      const text = this.i18n.t(locale, 'admin-server-unreachable', {
        code: server.code,
        host: server.host,
        since: formatSubscriptionExpiry(server.unreachableSince, locale),
        minutes,
      });
      try {
        await this.bot.api.sendMessage(admin.telegramId, text);
      } catch (err) {
        this.logger.warn(
          `Unreachable alert for ${server.code} to ${admin.telegramId} failed: ${String(err)}`,
        );
      }
    }
  }

  private async markAlerted(host: string): Promise<void> {
    try {
      await this.servers.markUnreachableAlerted(host);
    } catch (err) {
      this.logger.error(`Could not store the alert time for ${host}: ${String(err)}`);
    }
  }
}
