import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { XrayModule } from '../xray/xray.module';
import { SiteVisitsService } from './site-visits.service';

/** Pulls per-node visit batches into Postgres (D26). */
@Module({
  imports: [DatabaseModule, XrayModule],
  providers: [SiteVisitsService],
})
export class VisitsModule {}
