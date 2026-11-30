import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { XrayModule } from '../xray/xray.module';
import { TrafficService } from './traffic.service';

/** Pulls per-node key traffic into daily Postgres rows (D31). */
@Module({
  imports: [DatabaseModule, XrayModule],
  providers: [TrafficService],
})
export class TrafficModule {}
