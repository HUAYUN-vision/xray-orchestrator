import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import type { KeyIpRow } from '../../database/repositories/site-visits.repository';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import { UsersRepository } from '../../database/repositories/users.repository';
import { esc } from '../menu/format';
import type { AppBot, BotContext } from '../bot-context';
import type { BotHandler } from '../bot-handler.interface';

/** Admin-only command, added to the menu of admins' chats. */
export const GEO_ADMIN_COMMANDS = ['geo'] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIST_LIMIT = 30;

/**
 * `/geo` for admins (D29): countries of subscription fetches and of tunnel
 * connections, as two lists. The argument matches `/sites`.
 */
@Injectable()
export class GeoAdminHandler implements BotHandler {
  private readonly admins: ReadonlySet<string>;

  constructor(
    config: AppConfigService,
    private readonly users: UsersRepository,
    private readonly keys: UserKeysRepository,
    private readonly places: SiteVisitsRepository,
  ) {
    this.admins = new Set(config.get('ADMIN_USER_IDS'));
  }

  register(bot: AppBot): void {
    bot.filter((ctx) => this.isAdmin(ctx)).command('geo', (ctx) => this.geo(ctx));
  }

  async geo(ctx: BotContext): Promise<void> {
    const raw = typeof ctx.match === 'string' ? ctx.match : '';
    if (!raw.trim()) {
      await ctx.reply(ctx.t('admin-geo-usage'), { parse_mode: 'HTML' });
      return;
    }
    const keyIds = await this.resolve(raw);
    if (!keyIds) {
      await ctx.reply(ctx.t('admin-geo-unknown'), { parse_mode: 'HTML' });
      return;
    }
    const [subscriptions, connections] = await Promise.all([
      this.places.listSubscriptions(keyIds, LIST_LIMIT),
      this.places.listConnections(keyIds, LIST_LIMIT),
    ]);
    if (subscriptions.total === 0 && connections.total === 0) {
      await ctx.reply(ctx.t('admin-geo-empty'), { parse_mode: 'HTML' });
      return;
    }
    const text = [
      this.block(ctx, 'admin-geo-sub', subscriptions),
      '',
      this.block(ctx, 'admin-geo-conn', connections),
    ].join('\n');
    await ctx.reply(text, { parse_mode: 'HTML' });
  }

  private block(
    ctx: BotContext,
    title: 'admin-geo-sub' | 'admin-geo-conn',
    list: { total: number; rows: KeyIpRow[] },
  ): string {
    const head = ctx.t(title, { shown: list.rows.length, total: list.total });
    if (list.total === 0) return `${head}\n${ctx.t('admin-geo-none')}`;
    const lines = list.rows.map((row) =>
      ctx.t('admin-geo-row', {
        country: esc(countryLabel(row.country)),
        ip: esc(row.ip),
        seen: formatSeen(row.updatedAt),
      }),
    );
    return `${head}\n${lines.join('\n')}`;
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

function countryLabel(code: string | null): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return '—';
  const flag = String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  return `${flag} ${code}`;
}

function formatSeen(date: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(date.getUTCDate())}.${p2(date.getUTCMonth() + 1)}.${date.getUTCFullYear()} ${p2(date.getUTCHours())}:${p2(date.getUTCMinutes())} UTC`;
}
