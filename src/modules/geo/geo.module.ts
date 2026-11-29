import { Module } from '@nestjs/common';
import { CountryService } from './country.service';

/** Local IP-to-country lookup (D29). */
@Module({
  providers: [CountryService],
  exports: [CountryService],
})
export class GeoModule {}
