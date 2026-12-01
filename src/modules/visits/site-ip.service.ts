import { Injectable } from '@nestjs/common';
import { lookupAll } from './site-ip';

/** DNS for the last address of a visited site (D36). */
@Injectable()
export class SiteIpService {
  lookupAll(hosts: readonly string[]): Promise<Map<string, string[]>> {
    return lookupAll(hosts);
  }
}
