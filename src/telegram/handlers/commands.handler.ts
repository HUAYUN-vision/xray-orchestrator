import { Injectable } from '@nestjs/common';
import type { AppBot, BotContext } from '../bot-context';
import type { BotHandler } from '../bot-handler.interface';

/** Commands shown in the Telegram menu; descriptions come from `command-<name>` keys. */
export const MENU_COMMANDS = ['start', 'help', 'language'] as const;

/** /help. The command menu itself is applied by BotProfileService at startup. /start is in MenuHandler. */
@Injectable()
export class CommandsHandler implements BotHandler {
  register(bot: AppBot): void {
    bot.command('help', (ctx) => this.help(ctx));
  }

  async help(ctx: BotContext): Promise<void> {
    await ctx.reply(ctx.t('help'));
  }
}
