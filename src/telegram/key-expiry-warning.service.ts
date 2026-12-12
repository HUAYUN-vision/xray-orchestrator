import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { ExpiryWarning } from '../database/repositories/user-keys.repository';
import { UsersRepository } from '../database/repositories/users.repository';
import { I18nService } from '../i18n/i18n.service';
import { type ExpirySoonBatch, KeySyncService } from '../modules/keys/key-sync.service';
import type { AppBot } from './bot-context';
import { MenuService } from './menu/menu.service';
import { BOT } from './telegram.constants';

/**
 * Tells the owner when the hourly job finds a key inside the 24h or 12h window (D59).
 * One message per user lists that user's keys from this batch. One failed chat does not
 * stop the others. A missing user row is skipped.
 */
@Injectable()
export class KeyExpiryWarningService implements OnModuleInit {
  private readonly logger = new Logger(KeyExpiryWarningService.name);

  constructor(
    @Inject(BOT) private readonly bot: AppBot,
    private readonly sync: KeySyncService,
    private readonly users: UsersRepository,
    private readonly menu: MenuService,
    private readonly i18n: I18nService,
  ) {}

  onModuleInit(): void {
    this.sync.onExpirySoon((batch) => this.notify(batch));
  }

  private async notify(batch: ExpirySoonBatch): Promise<void> {
    const byUser = new Map<string, ExpiryWarning[]>();
    for (const key of batch.keys) {
      const list = byUser.get(key.userId);
      if (list) list.push(key);
      else byUser.set(key.userId, [key]);
    }
    const users = await this.users.findByIds([...byUser.keys()]);
    const byId = new Map(users.map((user) => [user.id, user]));
    for (const [userId, keys] of byUser) {
      const user = byId.get(userId);
      if (!user) continue;
      keys.sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime() || (a.id < b.id ? -1 : 1));
      const locale = this.i18n.resolve(user.language ?? undefined);
      const view = this.menu.expirySoonNotice(locale, batch.hours, keys);
      try {
        await this.bot.api.sendMessage(user.telegramId, view.text, {
          reply_markup: view.reply_markup,
        });
      } catch (err) {
        this.logger.warn(`Expiry reminder to ${user.telegramId} failed: ${String(err)}`);
      }
    }
  }
}
