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
import { BOT_PROFILE_LOGO } from '../../telegram/profile/bot-profile';
import { clientIp } from './client-ip';
import { wantsSubscriptionPage } from './subscription-audience';
import {
  renderSubscriptionPage,
  SUBSCRIPTION_PAGE_CSP,
  SUBSCRIPTION_ROBOTS,
} from './subscription-page';
import { detectFormat, type SubscriptionFormat, SubscriptionService } from './subscription.service';

/**
 * Subscription: GET /{GLOBAL_PREFIX}/sub/{keyId}.
 * Happ receives links, other VPN apps receive JSON (sing-box for Hiddify, xray-json otherwise).
 * A browser or a link-preview bot receives an HTML page (D49).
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

  /** Profile logo for the page and for `og:image`. Same JPEG the bot uploads to Telegram. */
  @Get('logo.jpg')
  logo(@Res() res: Response): void {
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(BOT_PROFILE_LOGO, (err) => {
      if (err && !res.headersSent) res.status(404).type('text/plain').end('Not found');
    });
  }

  @Get(':keyId')
  @Header('Cache-Control', 'no-store')
  async get(
    @Param('keyId', new ParseUUIDPipe({ version: '4' })) keyId: string,
    @Headers('user-agent') userAgent: string | string[] | undefined,
    @Headers('accept') accept: string | string[] | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Record<string, unknown>[] | Record<string, unknown> | string> {
    const sub = await this.loadSubscription(keyId, detectFormat(headerValue(userAgent)), req, res);
    res.vary('User-Agent, Accept');
    if (wantsSubscriptionPage(userAgent, accept)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', SUBSCRIPTION_PAGE_CSP);
      return renderSubscriptionPage({ ...sub.page, logoUrl: this.subscriptions.logoUrl() });
    }
    if (typeof sub.body === 'string') res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return sub.body;
  }

  @Get(':keyId/json')
  @Header('Cache-Control', 'no-store')
  async getJson(
    @Param('keyId', new ParseUUIDPipe({ version: '4' })) keyId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const sub = await this.loadSubscription(keyId, 'xray', req, res);
    return sub.body;
  }

  private async loadSubscription(
    keyId: string,
    format: SubscriptionFormat,
    req: Request,
    res: Response,
  ) {
    // Set before build so a 404 for an unknown key carries the same instruction.
    res.setHeader('X-Robots-Tag', SUBSCRIPTION_ROBOTS);
    const sub = await this.subscriptions.build(keyId, format);
    if (!sub) throw new NotFoundException();

    await this.remember(keyId, req);
    res.setHeader('Profile-Title', encodeProfileTitle(sub.title));
    res.setHeader('Profile-Update-Interval', '1');
    res.setHeader('Subscription-Userinfo', sub.userInfo);

    return sub;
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

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value.join(',');
  return value;
}
