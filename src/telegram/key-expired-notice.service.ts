import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { UsersRepository } from '../database/repositories/users.repository';
import { I18nService } from '../i18n/i18n.service';
import { type ExpiredKey, KeySyncService } from '../modules/keys/key-sync.service';
import type { AppBot } from './bot-context';
import { MenuService } from './menu/menu.service';
import { BOT } from './telegram.constants';

/**
 * Tells the owner when the hourly job has just expired their key (D56).
 * One failed chat does not stop the others. A missing user row is skipped.
 */
@Injectable()
export class KeyExpiredNoticeService implements OnModuleInit {
  private readonly logger = new Logger(KeyExpiredNoticeService.name);

  constructor(
    @Inject(BOT) private readonly bot: AppBot,
    private readonly sync: KeySyncService,
    private readonly users: UsersRepository,
    private readonly menu: MenuService,
    private readonly i18n: I18nService,
  ) {}

  onModuleInit(): void {
    this.sync.onExpired((keys) => this.notify(keys));
  }

  private async notify(keys: ExpiredKey[]): Promise<void> {
    const users = await this.users.findByIds([...new Set(keys.map((key) => key.userId))]);
    const byId = new Map(users.map((user) => [user.id, user]));
    for (const key of keys) {
      const user = byId.get(key.userId);
      if (!user) continue;
      const locale = this.i18n.resolve(user.language ?? undefined);
      const view = this.menu.expiredNotice(locale, key);
      try {
        await this.bot.api.sendMessage(user.telegramId, view.text, {
          reply_markup: view.reply_markup,
        });
      } catch (err) {
        this.logger.warn(
          `Expiry notice for ${key.id} to ${user.telegramId} failed: ${String(err)}`,
        );
      }
    }
  }
}
