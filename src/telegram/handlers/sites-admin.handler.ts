import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import { UsersRepository } from '../../database/repositories/users.repository';
import { esc } from '../menu/format';
import type { AppBot, BotContext } from '../bot-context';
import type { BotHandler } from '../bot-handler.interface';

/** Admin-only command, added to the menu of admins' chats. */
export const SITES_ADMIN_COMMANDS = ['sites'] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 30;

/**
 * `/sites` for admins (D26, D27): up to 30 hosts, most connections first.
 * The argument is a `users.id`, a Telegram id, or a key uuid.
 * Anyone else does not get this command. A miss is a short error, with no extra rows.
 */
@Injectable()
export class SitesAdminHandler implements BotHandler {
  private readonly admins: ReadonlySet<string>;

  constructor(
    config: AppConfigService,
    private readonly users: UsersRepository,
    private readonly keys: UserKeysRepository,
    private readonly visits: SiteVisitsRepository,
  ) {
    this.admins = new Set(config.get('ADMIN_USER_IDS'));
  }

  register(bot: AppBot): void {
    bot.filter((ctx) => this.isAdmin(ctx)).command('sites', (ctx) => this.sites(ctx));
  }

  async sites(ctx: BotContext): Promise<void> {
    const raw = typeof ctx.match === 'string' ? ctx.match : '';
    if (!raw.trim()) {
      await ctx.reply(ctx.t('admin-sites-usage'), { parse_mode: 'HTML' });
      return;
    }
    const keyIds = await this.resolve(raw);
    if (!keyIds) {
      await ctx.reply(ctx.t('admin-sites-unknown'), { parse_mode: 'HTML' });
      return;
    }
    const { total, rows } = await this.visits.listHosts(keyIds, LIST_LIMIT);
    if (total === 0) {
      await ctx.reply(ctx.t('admin-sites-empty'), { parse_mode: 'HTML' });
      return;
    }
    const lines = rows.map((row) =>
      ctx.t('admin-sites-row', {
        host: esc(row.host),
        seen: formatSeen(row.lastSeen),
        hits: row.hits,
      }),
    );
    const text = `${ctx.t('admin-sites-title', { shown: rows.length, total })}\n\n${lines.join('\n')}`;
    await ctx.reply(text, { parse_mode: 'HTML' });
  }

  /** `null` — nobody matched. An empty list is a known user who has no keys. */
  private async resolve(raw: string): Promise<string[] | null> {
    const arg = raw.trim();
    if (arg.length > 64) return null;
    if (/^\d{1,16}$/.test(arg)) {
      const telegramId = Number(arg);
      if (!Number.isSafeInteger(telegramId)) return null;
      const user = await this.users.findByTelegramId(telegramId);
      if (!user) return null;
      return (await this.keys.findByUser(user.id)).map((key) => key.id);
    }
    if (!UUID_RE.test(arg)) return null;
    const id = arg.toLowerCase();
    const [user] = await this.users.findByIds([id]);
    if (user) return (await this.keys.findByUser(user.id)).map((key) => key.id);
    const key = await this.keys.findById(id);
    return key ? [key.id] : null;
  }

  private isAdmin(ctx: BotContext): boolean {
    return this.admins.has(ctx.user?.id ?? '');
  }
}

function formatSeen(date: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(date.getUTCDate())}.${p2(date.getUTCMonth() + 1)}.${date.getUTCFullYear()} ${p2(date.getUTCHours())}:${p2(date.getUTCMinutes())} UTC`;
}
