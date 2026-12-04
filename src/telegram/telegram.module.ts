import { Module } from '@nestjs/common';
import { Bot } from 'grammy';
import { AppConfigService } from '../config/app-config.service';
import { DatabaseModule } from '../database/database.module';
import { I18nModule } from '../i18n/i18n.module';
import { KeysModule } from '../modules/keys/keys.module';
import { PaymentsModule } from '../modules/payments/payments.module';
import { ServersModule } from '../modules/servers/servers.module';
import { TariffsModule } from '../modules/tariffs/tariffs.module';
import { WidgetModule } from '../widget/widget.module';
import type { BotContext } from './bot-context';
import type { BotHandler } from './bot-handler.interface';
import { AdminHandler } from './handlers/admin.handler';
import { GeoAdminHandler } from './handlers/geo-admin.handler';
import { SitesAdminHandler } from './handlers/sites-admin.handler';
import { TariffAdminHandler } from './handlers/tariff-admin.handler';
import { CommandsHandler } from './handlers/commands.handler';
import { BotProfileService } from './profile/bot-profile.service';
import { I18nMiddleware } from './handlers/i18n.middleware';
import { LanguageHandler } from './handlers/language.handler';
import { MenuHandler } from './handlers/menu.handler';
import { UserMiddleware } from './handlers/user.middleware';
import { WidgetHandler } from './handlers/widget.handler';
import { BOT, BOT_HANDLERS } from './telegram.constants';
import { TelegramWebhookController } from './telegram-webhook.controller';
import { MenuService } from './menu/menu.service';
import { PaymentMessagesService } from './payment-messages.service';
import { ServerDownAlertService } from './server-down-alert.service';
import { TelegramService } from './telegram.service';
import { WidgetApiService } from './widget-api.service';

@Module({
  imports: [
    DatabaseModule,
    I18nModule,
    WidgetModule,
    KeysModule,
    ServersModule,
    TariffsModule,
    PaymentsModule,
  ],
  controllers: [TelegramWebhookController],
  providers: [
    {
      provide: BOT,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => new Bot<BotContext>(config.get('BOT_TOKEN')),
    },
    UserMiddleware,
    I18nMiddleware,
    BotProfileService,
    CommandsHandler,
    LanguageHandler,
    AdminHandler,
    TariffAdminHandler,
    SitesAdminHandler,
    GeoAdminHandler,
    MenuHandler,
    WidgetHandler,
    MenuService,
    {
      // Order matters: middleware runs in this order. UserMiddleware → I18nMiddleware first.
      // New handlers: add the class to providers and to `inject` here.
      provide: BOT_HANDLERS,
      inject: [
        UserMiddleware,
        I18nMiddleware,
        BotProfileService,
        CommandsHandler,
        LanguageHandler,
        AdminHandler,
        TariffAdminHandler,
        SitesAdminHandler,
        GeoAdminHandler,
        MenuHandler,
        WidgetHandler,
      ],
      useFactory: (...handlers: BotHandler[]) => handlers,
    },
    TelegramService,
    WidgetApiService,
    PaymentMessagesService,
    ServerDownAlertService,
  ],
  exports: [BOT, WidgetApiService],
})
export class TelegramModule {}
