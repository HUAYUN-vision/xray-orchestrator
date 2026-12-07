/**
 * Clients that open this bot's subscription URL (D52).
 * Xray JSON: Happ, v2rayN, v2rayNG, Streisand, FoXray, INCY.
 * Hiddify gets sing-box when its User-Agent contains `hiddify`.
 * Links are the author's store page or the GitHub releases page.
 */

export const APP_SCREEN = 'app';

export type AppPlatform = 'android' | 'ios' | 'mac' | 'windows';

export interface AppLink {
  /** Button label. The app name and the store, the same in every language. */
  label: string;
  url: string;
}

/** `platform` is null on the list of operating systems. `keyId` is set when opened from a key. */
export interface AppScreen {
  platform: AppPlatform | null;
  keyId: string | null;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

const PLATFORM_CODE: Record<string, AppPlatform> = {
  a: 'android',
  i: 'ios',
  m: 'mac',
  w: 'windows',
};

const CODE: Record<AppPlatform, string> = {
  android: 'a',
  ios: 'i',
  mac: 'm',
  windows: 'w',
};

/** `app`, `app:k:<uuid>`, `app:a`, `app:a:<uuid>`. `null` for anything else. */
export function parseAppScreen(data: string): AppScreen | null {
  if (data === APP_SCREEN) return { platform: null, keyId: null };
  let match = new RegExp(`^app:k:(${UUID})$`).exec(data);
  if (match) return { platform: null, keyId: match[1] };
  match = new RegExp(`^app:([aimw])(?::(${UUID}))?$`).exec(data);
  if (!match) return null;
  return { platform: PLATFORM_CODE[match[1]], keyId: match[2] ?? null };
}

/** Callback that opens the platform list, or one platform. */
export function appCallback(platform: AppPlatform | null, keyId: string | null): string {
  if (!platform) return keyId ? `app:k:${keyId}` : APP_SCREEN;
  const code = CODE[platform];
  return keyId ? `app:${code}:${keyId}` : `app:${code}`;
}

/** Back from the platform list returns home or the key. Back from apps returns the platform list. */
export function appBack(screen: AppScreen): string {
  if (screen.platform) return appCallback(null, screen.keyId);
  return screen.keyId ? `k:${screen.keyId}` : 'h';
}

const HAPP_PLAY = 'https://play.google.com/store/apps/details?id=com.happproxy';
const HAPP_APPLE = 'https://apps.apple.com/app/happ-proxy-utility/id6504287215';
const HAPP_APPLE_RU = 'https://apps.apple.com/ru/app/happ-lite/id6799917773';
const HAPP_DESKTOP = 'https://github.com/Happ-proxy/happ-desktop/releases/latest';
const V2RAYNG = 'https://github.com/2dust/v2rayNG/releases/latest';
const V2RAYN = 'https://github.com/2dust/v2rayN/releases/latest';
const HIDDIFY_PLAY = 'https://play.google.com/store/apps/details?id=app.hiddify.com';
const HIDDIFY_APPLE = 'https://apps.apple.com/app/hiddify-proxy-vpn/id6596777532';
const HIDDIFY_WIN = 'https://apps.microsoft.com/detail/9ndgwm32bnxk';
const HIDDIFY_DESKTOP = 'https://github.com/hiddify/hiddify-app/releases/latest';
const STREISAND = 'https://apps.apple.com/app/streisand/id6450534064';
const FOXRAY = 'https://apps.apple.com/app/foxray/id6448898396';
const INCY = 'https://apps.apple.com/app/incy/id6756943388';

export const APP_LINKS: Record<AppPlatform, readonly AppLink[]> = {
  android: [
    { label: 'Happ · Google Play', url: HAPP_PLAY },
    { label: 'v2rayNG · GitHub', url: V2RAYNG },
    { label: 'Hiddify · Google Play', url: HIDDIFY_PLAY },
  ],
  ios: [
    { label: 'Happ · App Store', url: HAPP_APPLE },
    { label: 'Happ · App Store RU', url: HAPP_APPLE_RU },
    { label: 'Streisand · App Store', url: STREISAND },
    { label: 'INCY · App Store', url: INCY },
    { label: 'FoXray · App Store', url: FOXRAY },
    { label: 'Hiddify · App Store', url: HIDDIFY_APPLE },
  ],
  mac: [
    { label: 'Happ · App Store', url: HAPP_APPLE },
    { label: 'v2rayN · GitHub', url: V2RAYN },
    { label: 'Hiddify · GitHub', url: HIDDIFY_DESKTOP },
    { label: 'FoXray · App Store', url: FOXRAY },
    { label: 'INCY · App Store', url: INCY },
  ],
  windows: [
    { label: 'Happ · GitHub', url: HAPP_DESKTOP },
    { label: 'v2rayN · GitHub', url: V2RAYN },
    { label: 'Hiddify · Microsoft Store', url: HIDDIFY_WIN },
  ],
};

export const APP_PLATFORMS: readonly AppPlatform[] = ['android', 'ios', 'mac', 'windows'];
