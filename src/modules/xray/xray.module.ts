import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { XrayNodeClient } from './xray-node.client';
import { XrayService } from './xray.service';

@Module({
  imports: [DatabaseModule],
  providers: [XrayNodeClient, XrayService],
  exports: [XrayService],
})
export class XrayModule {}
