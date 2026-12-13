import type { Locale } from '../../i18n/i18n.constants';

/** Replaces the default Helmet policy so the page's own stylesheet and logo can load. */
export const SUBSCRIPTION_PAGE_CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/**
 * Search engines must not index a subscription URL (D61).
 * Link-preview bots ignore this and still build the card from the Open Graph tags.
 */
export const SUBSCRIPTION_ROBOTS = 'noindex, noarchive';

/** Text already translated. The renderer does not look strings up. */
export interface SubscriptionPageContent {
  locale: Locale;
  /** Bot name. Also `og:title`. */
  name: string;
  heading: string;
  status: string;
  trafficLabel: string;
  /** Used traffic, with the limit when the key has one. */
  traffic: string;
  expiresLabel: string;
  /** Absolute expiry in UTC, already formatted. */
  expires: string;
  serversLabel: string;
  /** Country labels. No hosts and no keys. */
  servers: string[];
  serversEmpty: string;
  hint: string;
  /** `og:description`: traffic and expiry, without the subscription URL. */
  description: string;
}

export interface SubscriptionPage extends SubscriptionPageContent {
  /** Absolute HTTPS address of the logo. Link previews fetch this. */
  logoUrl: string;
}

/** `1 января 2027 г., 00:00 UTC`. The viewer's zone is unknown, so the clock is UTC. */
export function formatSubscriptionExpiry(expiresAt: Date, locale: Locale): string {
  const text = new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(expiresAt);
  return `${text} UTC`;
}

export function renderSubscriptionPage(page: SubscriptionPage): string {
  const servers =
    page.servers.length > 0
      ? `<ul>${page.servers.map((label) => `<li>${escapeHtml(label)}</li>`).join('')}</ul>`
      : `<p class="empty">${escapeHtml(page.serversEmpty)}</p>`;
  const logo = escapeHtml(page.logoUrl);
  const name = escapeHtml(page.name);
  const description = escapeHtml(page.description);

  return `<!DOCTYPE html>
<html lang="${escapeHtml(page.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#eef1f7">
<meta name="robots" content="${SUBSCRIPTION_ROBOTS}">
<title>${name} — ${escapeHtml(page.heading)}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${logo}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${name}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${name}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${logo}">
<link rel="icon" href="logo.jpg" type="image/jpeg">
<style>
  :root {
    color-scheme: light;
    --navy: #14224a;
    --muted: #5c6b8a;
    --gold: #8d6b2f;
    --gold-soft: #f8f1e3;
    --line: #e4e8f2;
    --wash: #f5f7fb;
    --bg: #eef1f7;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: var(--navy);
    background:
      radial-gradient(900px 420px at 50% -80px, #ffffff 0%, transparent 60%),
      var(--bg);
  }
  main {
    width: min(440px, calc(100% - 32px));
    margin: 28px auto 48px;
    padding: 12px 22px 24px;
    background: #fff;
    border: 1px solid var(--line);
    border-radius: 28px;
    box-shadow: 0 18px 50px rgba(20, 34, 74, 0.08);
  }
  .logo {
    display: block;
    width: min(220px, 70%);
    height: auto;
    margin: 0 auto;
  }
  .status {
    width: fit-content;
    margin: 0 auto 18px;
    padding: 5px 12px;
    border-radius: 999px;
    background: var(--gold-soft);
    color: var(--gold);
    font-size: 13px;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  h1 {
    margin: 0 0 16px;
    text-align: center;
    font-size: 28px;
    font-weight: 700;
    letter-spacing: -0.03em;
  }
  .stats { display: grid; gap: 10px; }
  .stats section, .servers {
    padding: 14px 16px;
    border-radius: 18px;
    background: var(--wash);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .value, .empty { margin: 0; font-size: 18px; font-weight: 650; line-height: 1.35; }
  .empty { font-size: 15px; font-weight: 500; color: var(--muted); }
  .servers { margin-top: 10px; }
  .servers ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .servers li {
    padding: 8px 12px;
    border-radius: 999px;
    background: #fff;
    border: 1px solid var(--line);
    font-size: 15px;
  }
  .hint {
    margin: 16px 4px 0;
    color: var(--muted);
    font-size: 14px;
    line-height: 1.5;
  }
</style>
</head>
<body>
<main>
  <img class="logo" src="logo.jpg" alt="${name}" width="1408" height="1408">
  <p class="status">${escapeHtml(page.status)}</p>
  <h1>${escapeHtml(page.heading)}</h1>
  <div class="stats">
    <section>
      <h2>${escapeHtml(page.trafficLabel)}</h2>
      <p class="value">${escapeHtml(page.traffic)}</p>
    </section>
    <section>
      <h2>${escapeHtml(page.expiresLabel)}</h2>
      <p class="value">${escapeHtml(page.expires)}</p>
    </section>
  </div>
  <section class="servers">
    <h2>${escapeHtml(page.serversLabel)}</h2>
    ${servers}
  </section>
  <p class="hint">${escapeHtml(page.hint)}</p>
</main>
</body>
</html>
`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
