import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { I18nModule } from '../../i18n/i18n.module';
import { GeoModule } from '../geo/geo.module';
import { XrayModule } from '../xray/xray.module';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';

@Module({
  imports: [DatabaseModule, I18nModule, XrayModule, GeoModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
