import {
  Controller,
  Get,
  Header,
  Headers,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  Res,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { CountryService } from '../geo/country.service';
import { encodeProfileTitle } from '../../common/traffic-text';
import { clientIp } from './client-ip';
import { detectFormat, SubscriptionService } from './subscription.service';

/**
 * Subscription for VPN client apps: GET /{GLOBAL_PREFIX}/sub/{keyId}.
 * Format by User-Agent: sing-box for Hiddify, xray-json for everyone else.
 */
@ApiExcludeController()
@Controller({ path: 'sub', version: VERSION_NEUTRAL })
export class SubscriptionController {
  private readonly logger = new Logger(SubscriptionController.name);

  constructor(
    private readonly subscriptions: SubscriptionService,
    private readonly places: SiteVisitsRepository,
    private readonly countries: CountryService,
  ) {}

  @Get(':keyId')
  @Header('Cache-Control', 'no-store')
  async get(
    @Param('keyId', new ParseUUIDPipe({ version: '4' })) keyId: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Record<string, unknown>[] | Record<string, unknown>> {
    const sub = await this.subscriptions.build(keyId, detectFormat(userAgent));
    if (!sub) throw new NotFoundException();

    await this.remember(keyId, req);
    res.setHeader('Profile-Title', encodeProfileTitle(sub.title));
    res.setHeader('Profile-Update-Interval', '1');
    res.setHeader('Subscription-Userinfo', sub.userInfo);
    return sub.body;
  }

  /** A failed note must not stop the client from receiving the subscription. */
  private async remember(keyId: string, req: Request): Promise<void> {
    const ip = clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for']);
    if (!ip) return;
    try {
      await this.places.noteSubscription({
        userKeyId: keyId.toLowerCase(),
        ip,
        country: this.countries.code(ip),
        seenAt: new Date(),
      });
    } catch (err) {
      this.logger.warn(`Subscription address was not stored: ${String(err)}`);
    }
  }
}
