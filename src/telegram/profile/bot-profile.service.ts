import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { I18nService } from '../../i18n/i18n.service';
import type { AppBot } from '../bot-context';
import type { BotHandler } from '../bot-handler.interface';
import { LOCAL_BOT_NAME_SUFFIX, syncBotProfile } from './bot-profile';

/**
 * On startup, compares the Telegram profile with Fluent (`bot-name`, `bot-description`,
 * `bot-about`, command descriptions) and `logo.jpg`, and updates whatever differs.
 */
@Injectable()
export class BotProfileService implements BotHandler {
  private readonly logger = new Logger(BotProfileService.name);

  constructor(
    private readonly i18n: I18nService,
    private readonly config: AppConfigService,
  ) {}

  /** Nothing to subscribe to: the profile is applied once in `init`. */
  register(): void {}

  async init(bot: AppBot): Promise<void> {
    try {
      const nameSuffix = this.config.isProduction ? '' : LOCAL_BOT_NAME_SUFFIX;
      const { updated, warnings } = await syncBotProfile(bot.api, this.i18n, undefined, nameSuffix);
      for (const warning of warnings) this.logger.warn(`Bot profile: ${warning}`);
      if (updated.length === 0) this.logger.log('Bot profile is up to date');
      else this.logger.log(`Bot profile updated: ${updated.join(', ')}`);
    } catch (err) {
      this.logger.warn(`Failed to sync bot profile: ${String(err)}`);
    }
  }
}
