import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { open, type CountryResponse, type Reader } from 'maxmind';

const nodeRequire = createRequire(__filename);

/**
 * Country of a public address from the local GeoLite2 Country database (D29).
 * A miss, a private address and a missing file all return null. Nothing is sent out.
 */
@Injectable()
export class CountryService implements OnModuleInit {
  private readonly logger = new Logger(CountryService.name);
  private reader: Reader<CountryResponse> | null = null;

  async onModuleInit(): Promise<void> {
    try {
      const gz = nodeRequire.resolve('geolite2-country/GeoLite2-Country.mmdb.gz');
      const bytes = gunzipSync(readFileSync(gz));
      const name = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      const file = join(tmpdir(), `geolite2-country-${name}.mmdb`);
      if (!existsSync(file)) writeFileSync(file, bytes);
      this.reader = await open<CountryResponse>(file);
    } catch (err) {
      this.logger.warn(`Country database did not open: ${String(err)}`);
    }
  }

  /** ISO 3166-1 alpha-2, or null when the address is not in the database. */
  code(ip: string): string | null {
    if (!this.reader) return null;
    try {
      const hit = this.reader.get(ip);
      const code = hit?.country?.iso_code ?? hit?.registered_country?.iso_code;
      return code && /^[A-Z]{2}$/.test(code) ? code : null;
    } catch {
      return null;
    }
  }
}
