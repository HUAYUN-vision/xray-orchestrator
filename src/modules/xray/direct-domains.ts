/**
 * Direct-routing names for client configs. No `geosite:` / `geoip:` — Happ on iOS
 * cannot load those dat files inside the 50 MB Network Extension limit.
 *
 * ccTLDs cover every `.ru` / `.cn` (and IDN equivalents). Extras are services
 * on other suffixes where a person is logged in. Direct routing keeps the
 * home address on that session, so the service does not see the VPN exit.
 * Apple is direct too: `apple.com`, `icloud.com`, and the `.apple` zone
 * (`token.safebrowsing.apple`). They stay out of the RU/CN DNS groups.
 */

export const RU_TLDS = ['ru', 'su', 'xn--p1ai'] as const;
export const CN_TLDS = ['cn', 'xn--fiqs8s', 'xn--fiqz9s'] as const;

export const PRIVATE_DOMAINS = [
  'localhost',
  'local',
  'lan',
  'localdomain',
  'home',
  'internal',
  'invalid',
  'arpa',
] as const;

/**
 * Russian services hosted off `.ru` / `.su` / `.рф`.
 * Logged-in products people in Russia open often. The site then sees the
 * client IP next to a named account.
 */
export const RU_EXTRA_DOMAINS = [
  'sberbank.com',
  'qiwi.com',
  'yandex.net',
  'yandex.com',
  'yastatic.net',
  'yandexcloud.net',
  'vk.com',
  'userapi.com',
  'vk-cdn.net',
  'vkuser.net',
  'vkuseraudio.net',
  'vkuservideo.net',
  'mycdn.me',
  'mradx.net',
  'my.com',
  'wbstatic.net',
  'avito.st',
  'okko.tv',
  'ivicdn.tv',
  'edge-msk-1.kinescopecdn.net',
  'edge-msk-8.kinescopecdn.net',
  'edge-msk-10.kinescopecdn.net',
  'edge-msk-11.kinescopecdn.net',
  'premier.one',
  'more.tv',
  '2gis.com',
  'habr.com',
  'pobeda.aero',
  // Yandex: Disk, Taxi, Metrika, Cloud, Bank. The account is Yandex ID.
  'yadi.sk',
  'ya.cc',
  'yandex.st',
  'yandex.cloud',
  'yandex.taxi',
  'eda.yandex',
  'yandexgo.com',
  'yandex.pro',
  'yandex-bank.net',
  'yastat.net',
  'yandexmetrica.com',
  'webvisor.com',
  'webvisor.org',
  'turbopages.org',
  'naydex.net',
  'clstorage.net',
  'yndx.net',
  // VK and Mail: messenger, pay, video CDN, mail storage.
  'vk.me',
  'vkmessenger.com',
  'vkontakte.com',
  'mvk.com',
  'vk.cc',
  'vk.link',
  'vkpay.com',
  'vkpay.io',
  'vk-apps.com',
  'ok.me',
  'boosty.to',
  'vk-portal.net',
  'vkcdnservice.com',
  'cdn-vk.net',
  'vkuseraudio.com',
  'vkuservideo.com',
  'vkuserlive.net',
  'bizmrg.com',
  'smailru.net',
  'vmailru.net',
  'attachmy.com',
  'staticmy.com',
  'datacloudmy.com',
  // Banks, brokers, payments. The session is tied to a person.
  'alfabank.st',
  'alfa.me',
  'gazprombank.com',
  'vtb.com',
  'tochka.com',
  'home.bank',
  'tinkoff-group.com',
  'tbank-online.com',
  'tinkoffmobile.com',
  'tinkoff.ai',
  't-finance.group',
  't.finance',
  'koshelek.app',
  'koronapay.com',
  'moex.com',
  'best2pay.net',
  'rbsgate.com',
  'spasibo.digital',
  'sberauto.com',
  'sbercloud.tech',
  'megamarket.tech',
  'zvuk.com',
  'giga.chat',
  // Marketplaces. Orders and payments sit on the account.
  'ozon.com',
  'ozonusercontent.com',
  'avito.com',
  'paywb.com',
  'wbcontent.net',
  'wibes.com',
  // Operators and everyday services with a personal account.
  'megafon.com',
  'megafon.cloud',
  'mts-ws.net',
  'dbo-dengi.online',
  'o7.com',
  'cdek.shopping',
  'whoosh.bike',
  'dodois.io',
  'renins.com',
  'emias.info',
  // Antivirus and bank anti-fraud. They see the device and the exit address.
  'kaspersky.com',
  'kaspersky-labs.com',
  'drweb.com',
  'ngenix.net',
  'group-ib.com',
  'cert-gib.com',
  'gibdev.net',
  'f6.security',
  'f6.dev',
] as const;

/** Chinese services hosted off `.cn` / `.中国`. */
export const CN_EXTRA_DOMAINS = [
  'wechat.com',
  'weixinbridge.com',
  'wechatpay.com',
  'tenpay.com',
  'qq.com',
  'gtimg.com',
  'idqqimg.com',
  'myqcloud.com',
  'tencent.com',
  'tencent-cloud.net',
  'tencentcs.com',
  'servicewechat.com',
  'alipay.com',
  'alipayobjects.com',
  'antgroup.com',
  'alibaba.com',
  'alibabacloud.com',
  'aliyun.com',
  'aliyuncs.com',
  'alicdn.com',
  'taobao.com',
  'goofish.com',
  'tmall.com',
  'mmstat.com',
  '1688.com',
  'amap.com',
  'autonavi.com',
  'dingtalk.com',
  'youku.com',
  'baidu.com',
  'bdstatic.com',
  'bdimg.com',
  'bcebos.com',
  'baidupcs.com',
  'douyin.com',
  'douyinpic.com',
  'douyinstatic.com',
  'douyinvod.com',
  'toutiao.com',
  'bytedance.com',
  'doubao.com',
  'byteimg.com',
  'snssdk.com',
  'pstatp.com',
  'ixigua.com',
  'jd.com',
  '360buyimg.com',
  'pinduoduo.com',
  'yangkeduo.com',
  'meituan.com',
  'meituan.net',
  'sankuai.com',
  'mtyun.com',
  'dpfile.com',
  'dianping.com',
  'ele.me',
  'elemecdn.com',
  'xiaohongshu.com',
  'xhscdn.com',
  'vip.com',
  'suning.com',
  'weibo.com',
  'bilibili.com',
  'hdslb.com',
  'biliapi.net',
  'iqiyi.com',
  'iqiyipic.com',
  'kuaishou.com',
  'zhihu.com',
  'zhimg.com',
  'douban.com',
  'netease.com',
  '163.com',
  '126.net',
  'sohu.com',
  'ifeng.com',
  'ctrip.com',
  'trip.com',
  'didiglobal.com',
  'xiaojukeji.com',
  'didichuxing.com',
  'udache.com',
  'didistatic.com',
  'didialift.com',
  'qunar.com',
  'qunarzz.com',
  'fliggy.com',
  'ly.com',
  'elong.com',
  'hellobike.com',
  'hello-inc.com',
  'helloglobal.com',
  'mobike.com',
  'qingjuchuxing.com',
  'tujia.com',
  'xiaozhu.com',
  'muniao.com',
  'ziroom.com',
  'ke.com',
  'lianjia.com',
  'anjuke.com',
  'fang.com',
  '58.com',
  'ganji.com',
  'huazhu.com',
  'jinjiang.com',
  'atour.com',
  'bthhotels.com',
  'unionpay.com',
  '95516.com',
  'ccb.com',
  'abchina.com',
  'bankcomm.com',
  'cmbchina.com',
  'chinamobile.com',
  '10010.com',
  'huawei.com',
  'huaweicloud.com',
  'hicloud.com',
  'xiaomi.com',
  'mi.com',
  'miui.com',
  'oppo.com',
  'wangsu.com',
  'qiniu.com',
  'qiniucdn.com',
  // Accounts and CDNs of the same apps, on suffixes the list did not cover.
  // People in Russia open AliExpress and these Chinese apps while the VPN is on.
  'weiyun.com',
  'qqmail.com',
  'foxmail.com',
  'wegame.com',
  'cainiao.com',
  'fcbox.com',
  'alimama.com',
  'taobaocdn.com',
  'antfin.com',
  'aliexpress.com',
  'zijieapi.com',
  'volcengine.com',
  'volces.com',
  'huoshan.com',
  'amemv.com',
  'douyincdn.com',
  'iesdouyin.com',
  'gifshow.com',
  'yximgs.com',
  'ksapisrv.com',
  'kwimgs.com',
  'xhslink.com',
  'b23.tv',
  'biligame.com',
  'baidubce.com',
  '126.com',
  '127.net',
  'yeah.net',
  'youdao.com',
  '163yun.com',
  'jdcloud.com',
  'jdpay.com',
  'pddpic.com',
  'sina.com',
  'sinaimg.com',
  'pps.tv',
  'qiyi.com',
  'vmall.com',
  'dbank.com',
  'dbankcloud.com',
  'hihonor.com',
  'vivo.com',
  // Banks, UnionPay merchants, carriers. A payment session names the person.
  'icbc.com',
  'bankofchina.com',
  'psbc.com',
  'citicbank.com',
  'cebbank.com',
  'pingan.com',
  'chinapay.com',
  'chinaums.com',
  'chinatelecom.com',
  'chinaunicom.com',
] as const;

/**
 * `apple.com`, `icloud.com`, and the `.apple` TLD (`token.safebrowsing.apple`).
 * Other Apple suffixes are not included.
 */
export const APPLE_TLDS = ['apple'] as const;
export const APPLE_DOMAINS = ['apple.com', 'icloud.com', ...APPLE_TLDS] as const;

export const RU_DIRECT_DOMAINS = [...RU_TLDS, ...RU_EXTRA_DOMAINS];
export const CN_DIRECT_DOMAINS = [...CN_TLDS, ...CN_EXTRA_DOMAINS];

export const ALL_DIRECT_DOMAINS = [
  ...RU_DIRECT_DOMAINS,
  ...CN_DIRECT_DOMAINS,
  ...APPLE_DOMAINS,
  ...PRIVATE_DOMAINS,
];

/** How many visited RU/CN hosts a subscription may add on top of the static list. */
export const VISITED_DIRECT_LIMIT = 1000;

/** One process re-reads visited hosts at most this often. */
export const VISITED_DIRECT_CACHE_MS = 10 * 60 * 1000;

/** A host from `site_host_ips` added to the direct rule. `CN` is China. */
export interface VisitedDirectHost {
  host: string;
  country: 'RU' | 'CN';
}

/** True when the static direct list already matches this host or a parent label. */
export function coveredByStaticDirect(host: string): boolean {
  const name = host.trim().toLowerCase().replace(/\.+$/, '');
  if (!name) return false;
  return ALL_DIRECT_DOMAINS.some((suffix) => name === suffix || name.endsWith(`.${suffix}`));
}

function directCountry(code: string): 'RU' | 'CN' | null {
  if (code === 'RU' || code === 'CN') return code;
  return null;
}

/**
 * Top visited hosts whose address is in Russia or China and that the static
 * list does not already send direct. The rule gets the exact host.
 * Zero hits do not take a slot. Ties break by host, ascending.
 */
export function pickVisitedDirectHosts(
  rows: readonly { host: string; country: string; hits: number }[],
  limit = VISITED_DIRECT_LIMIT,
): VisitedDirectHost[] {
  const ranked = [...rows].sort((a, b) => b.hits - a.hits || a.host.localeCompare(b.host));
  const picked: VisitedDirectHost[] = [];
  const seen = new Set<string>();
  for (const row of ranked) {
    if (picked.length >= limit) break;
    const country = directCountry(row.country);
    if (!country || !(row.hits > 0)) continue;
    const host = row.host.trim().toLowerCase().replace(/\.+$/, '');
    if (!host || seen.has(host) || coveredByStaticDirect(host)) continue;
    seen.add(host);
    picked.push({ host, country });
  }
  return picked;
}

/** Xray: `domain:example.com` matches the name and every subdomain. */
export function asXrayDomains(names: readonly string[]): string[] {
  return names.map((name) => `domain:${name}`);
}

/**
 * sing-box `domain_suffix`. Leading dot on a short TLD so a raw-string matcher
 * cannot treat `ru` as a suffix of `guru`, or `apple` as a suffix of
 * `pineapple`. Private names stay unprefixed so `localhost` still matches itself.
 */
export function asSingboxSuffixes(names: readonly string[]): string[] {
  const tlds = new Set<string>([...RU_TLDS, ...CN_TLDS, ...APPLE_TLDS]);
  return names.map((name) => (tlds.has(name) ? `.${name}` : name));
}
