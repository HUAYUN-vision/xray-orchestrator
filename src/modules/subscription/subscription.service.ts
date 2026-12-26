import { Injectable, Logger } from '@nestjs/common';
import { serverCountryLabel } from '../../common/country-label';
import { subscriptionUserInfo, trafficRatio } from '../../common/traffic-text';
import { AppConfigService } from '../../config/app-config.service';
import { ServersRepository } from '../../database/repositories/servers.repository';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import { UsersRepository } from '../../database/repositories/users.repository';
import type { Locale } from '../../i18n/i18n.constants';
import { I18nService } from '../../i18n/i18n.service';
import {
  asXrayDomains,
  pickVisitedDirectHosts,
  VISITED_DIRECT_CACHE_MS,
  type VisitedDirectHost,
} from '../xray/direct-domains';
import { buildSingboxClientConfig, type SingboxServer } from '../xray/singbox-client-config';
import {
  buildXrayClientConfig,
  DIRECT_IP_CIDRS,
  XRAY_DIRECT_DOMAINS,
} from '../xray/xray-client-config';
import { XrayService, formatVlessLink } from '../xray/xray.service';
import { formatSubscriptionExpiry, type SubscriptionPageContent } from './subscription-page';

/**
 * `xray`: array of Xray configs, one per server (v2rayN, v2rayNG, Streisand, V2Box).
 * `singbox`: one sing-box config with all servers (Hiddify).
 */
export type SubscriptionFormat = 'xray' | 'singbox' | 'happ';

/** Format by the client's User-Agent; anything unknown gets xray-json. */
export function detectFormat(userAgent: string | undefined): SubscriptionFormat {
  if (/\bhapp\b/i.test(userAgent ?? '')) return 'happ';
  return /hiddify/i.test(userAgent ?? '') ? 'singbox' : 'xray';
}

export interface Subscription {
  /** Response body: `Record[]` for xray, `Record` for singbox, link list for Happ. */
  body: string | Record<string, unknown>[] | Record<string, unknown>;
  /** `subscription-userinfo` header value: traffic and expiry for client apps. */
  userInfo: string;
  /** `profile-title`: VPN name from `bot-name`. Traffic stays in `userInfo` (D57). */
  title: string;
  /** Browser page copy. The config itself stays in `body` (D49). */
  page: SubscriptionPageContent;
}

/**
 * Builds the subscription for a key. Russian and Chinese sites and private networks
 * go direct (ccTLD suffixes plus extras, see the client-config builders). Up to 100
 * visited hosts whose address is in Russia or China are added on top (D40).
 * Everything else goes through the proxy. xray-json or sing-box depending on the client.
 * Served at GET /{prefix}/sub/{keyId}.
 */
@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);
  private visitedDirect: { at: number; hosts: VisitedDirectHost[] } | null = null;
  /** Hosts with a background reachability probe already running in this process. */
  private readonly probing = new Set<string>();

  constructor(
    private readonly keys: UserKeysRepository,
    private readonly servers: ServersRepository,
    private readonly users: UsersRepository,
    private readonly i18n: I18nService,
    private readonly xray: XrayService,
    private readonly config: AppConfigService,
    private readonly visits: SiteVisitsRepository,
  ) {}

  /** Public subscription URL for a key. */
  buildUrl(keyId: string): string {
    const base = this.config.get('PUBLIC_URL');
    if (!base) throw new Error('PUBLIC_URL is not set: subscription links are unavailable');
    return new URL(`${this.config.get('GLOBAL_PREFIX')}/sub/${keyId}`, `${base}/`).toString();
  }

  /** Absolute URL of the profile logo. Link-preview bots fetch it as `og:image`. */
  logoUrl(): string {
    const base = this.config.get('PUBLIC_URL');
    if (!base) throw new Error('PUBLIC_URL is not set: subscription links are unavailable');
    return new URL(`${this.config.get('GLOBAL_PREFIX')}/sub/logo.jpg`, `${base}/`).toString();
  }

  /** `null` if the key does not exist, expired or was deleted. */
  async build(keyId: string, format: SubscriptionFormat = 'xray'): Promise<Subscription | null> {
    const key = await this.keys.findActive(keyId);
    if (!key) return null;

    const [serverRows, extraDirect, owners] = await Promise.all([
      this.servers.findEnabled(),
      this.visitedDirectHosts(),
      this.users.findByIds([key.userId]),
    ]);
    const locale = this.i18n.resolve(owners[0]?.language ?? undefined);
    const servers = await this.reachableServers(serverRows, locale);
    const body =
      format === 'happ'
        ? buildHapp(key.id, servers, extraDirect)
        : format === 'singbox'
          ? buildSingboxClientConfig({ clientId: key.id, servers, extraDirect })
          : servers.map((s) =>
              buildXrayClientConfig({
                clientId: key.id,
                host: s.host,
                params: s.params,
                label: s.label,
                extraDirect,
              }),
            );

    const userInfo = subscriptionUserInfo(
      key.trafficUsed,
      key.trafficLimit,
      Math.floor(key.expiresAt.getTime() / 1000),
    );
    const title = this.i18n.t(locale, 'bot-name');
    const page = this.page(locale, key, servers);

    return { body, userInfo, title, page };
  }

  /** Copy for the browser page. Server labels only: hosts and keys stay in `body`. */
  private page(
    locale: Locale,
    key: { trafficUsed: number; trafficLimit: number | null; expiresAt: Date },
    servers: SingboxServer[],
  ): SubscriptionPageContent {
    const traffic = trafficRatio(this.i18n, locale, key.trafficUsed, key.trafficLimit);
    const expiresLabel = this.i18n.t(locale, 'sub-page-expires');
    const expires = formatSubscriptionExpiry(key.expiresAt, locale);
    return {
      locale,
      name: this.i18n.t(locale, 'bot-name'),
      heading: this.i18n.t(locale, 'sub-page-heading'),
      status: this.i18n.t(locale, 'sub-page-status'),
      trafficLabel: this.i18n.t(locale, 'sub-page-traffic'),
      traffic,
      expiresLabel,
      expires,
      serversLabel: this.i18n.t(locale, 'sub-page-servers'),
      servers: servers.map((server) => server.label),
      serversEmpty: this.i18n.t(locale, 'sub-page-servers-empty'),
      hint: this.i18n.t(locale, 'sub-page-hint'),
      description: this.i18n.t(locale, 'sub-page-description', {
        traffic,
        expiresLabel,
        expires,
      }),
    };
  }

  /**
   * RU/CN hosts from `site_host_ips`, cached for 10 minutes.
   * A failed read keeps the previous cache, or the static list alone.
   */
  private async visitedDirectHosts(): Promise<VisitedDirectHost[]> {
    const now = Date.now();
    const cached = this.visitedDirect;
    if (cached && now - cached.at < VISITED_DIRECT_CACHE_MS) return cached.hosts;
    try {
      const rows = await this.visits.listHostsByCountry(['RU', 'CN']);
      const hosts = pickVisitedDirectHosts(rows);
      this.visitedDirect = { at: now, hosts };
      return hosts;
    } catch (error) {
      this.logger.warn(`Visited direct hosts unavailable: ${String(error)}`);
      return cached?.hosts ?? [];
    }
  }

  /**
   * Enabled servers with Reality params.
   * A server already marked unreachable is left out of this body. One background
   * probe per host checks it without delaying the response (D51).
   */
  private async reachableServers(
    servers: Awaited<ReturnType<ServersRepository['findEnabled']>>,
    locale: Locale,
  ): Promise<SingboxServer[]> {
    const waiting = servers.filter((server) => server.unreachableSince == null);
    for (const server of servers) {
      if (server.unreachableSince != null) this.scheduleProbe(server);
    }
    const results = await Promise.allSettled(
      waiting.map((server) => this.xray.getRealityParams(server)),
    );
    const out: SingboxServer[] = [];
    results.forEach((r, i) => {
      const server = waiting[i];
      if (r.status === 'fulfilled') {
        out.push({ label: serverLabel(server.code, locale), host: server.host, params: r.value });
      } else {
        this.logger.warn(`Skipping ${server.code} in subscription: ${String(r.reason)}`);
      }
    });
    return out;
  }

  /** One in-flight probe per host. The result is not mixed into the current body. */
  private scheduleProbe(
    server: Awaited<ReturnType<ServersRepository['findEnabled']>>[number],
  ): void {
    if (this.probing.has(server.host)) return;
    this.probing.add(server.host);
    setImmediate(() => {
      void this.probe(server).finally(() => {
        this.probing.delete(server.host);
      });
    });
  }

  /**
   * A cache hit is not proof the node is up, so the cached Reality params are dropped
   * and `POST /commands` runs. Success fills the cache again for the next subscription.
   */
  private async probe(
    server: Awaited<ReturnType<ServersRepository['findEnabled']>>[number],
  ): Promise<void> {
    try {
      this.xray.forget(server);
      await this.xray.getRealityParams(server);
    } catch (error) {
      this.logger.warn(`Background probe of ${server.code} failed: ${String(error)}`);
    }
  }
}

/** `nl` → `🇳🇱 Нидерланды` in the key owner's language. Not a country code: uppercased, no flag. */
export function serverLabel(code: string, locale: Locale): string {
  return serverCountryLabel(code, locale);
}

// Happ imports one active routing profile alongside all server links.
// Keep the large profile in the body to avoid HTTP header size limits.
function buildHapp(
  id: string,
  servers: SingboxServer[],
  extra: readonly VisitedDirectHost[],
): string {
  if (!servers.length) return '';
  const profile = {
    Name: 'Huayun RU CN',
    GlobalProxy: 'true',
    DomainStrategy: 'IPOnDemand',
    DomesticDNSType: 'DoU',
    DomesticDNSIP: '223.5.5.5',
    RemoteDNSType: 'DoU',
    RemoteDNSIP: '8.8.8.8',
    DirectSites: [...XRAY_DIRECT_DOMAINS, ...asXrayDomains(extra.map((row) => row.host))],
    DirectIp: DIRECT_IP_CIDRS,
    ProxySites: [],
    ProxyIp: [],
    BlockSites: [],
    BlockIp: [],
    FakeDNS: 'false',
  };
  const routing = 'happ://routing/onadd/' + Buffer.from(JSON.stringify(profile)).toString('base64');
  return [routing, ...servers.map((s) => formatVlessLink(s.host, id, s.label, s.params))].join(
    '\n',
  );
}
