/**
 * Who should see the HTML subscription page (D49).
 * VPN apps receive their native subscription. A browser and a link-preview bot get the page.
 */
const PREVIEW_BOT =
  /TelegramBot|Twitterbot|facebookexternalhit|Facebot|WhatsApp|Slackbot|Discordbot|LinkedInBot|vkShare|SkypeUriPreview|Iframely|redditbot|Pinterest/i;

/** Known subscription clients. They always receive a subscription, even with a browser-like Accept. */
const VPN_CLIENT =
  /hiddify|v2ray|happ|streisand|v2box|foxray|incy|clash|sing-?box|shadowrocket|quantumult|\bsurge\b|loon|\bstash\b|neko|karing|throne|prizrak|koala/i;

const BROWSER = /Mozilla\//i;

export function wantsSubscriptionPage(
  userAgent: string | string[] | undefined,
  accept: string | string[] | undefined,
): boolean {
  const ua = headerValue(userAgent);
  if (PREVIEW_BOT.test(ua)) return true;
  if (VPN_CLIENT.test(ua)) return false;
  if (!BROWSER.test(ua)) return false;
  return prefersHtml(headerValue(accept));
}

/** `text/html` is listed and is not ranked below `application/json`. `*` does not count. */
function prefersHtml(accept: string): boolean {
  let html = 0;
  let json = 0;
  for (const part of accept.split(',')) {
    const [rawType, ...params] = part.split(';');
    const type = rawType?.trim().toLowerCase() ?? '';
    const q = quality(params);
    if (type === 'text/html') html = q;
    else if (type === 'application/json') json = q;
  }
  return html > 0 && html >= json;
}

function quality(params: string[]): number {
  for (const param of params) {
    const [name, value] = param.split('=').map((piece) => piece.trim().toLowerCase());
    if (name !== 'q') continue;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 1;
}

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join(',');
  return value ?? '';
}
