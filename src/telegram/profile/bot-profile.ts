import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { InputFile } from 'grammy';
import { DEFAULT_LOCALE, type Locale } from '../../i18n/i18n.constants';
import type { I18nService } from '../../i18n/i18n.service';
import type { AppBot } from '../bot-context';
import { MENU_COMMANDS } from '../handlers/commands.handler';

/** JPEG the bot uploads as its profile photo. Absent file means “leave the current photo”. */
export const BOT_PROFILE_LOGO = join(__dirname, 'logo.jpg');

/**
 * Remembers which file Telegram stored after the last upload.
 * Telegram recompresses the JPEG, so the bytes we send never match `getUserProfilePhotos`.
 */
export const BOT_PROFILE_PHOTO_STATE = join(process.cwd(), 'data', 'bot-profile-photo.json');

/** Telegram limits: name 64, empty-chat description 512, profile “about” 120. */
export const BOT_PROFILE_LIMITS = {
  name: 64,
  description: 512,
  about: 120,
} as const;

/** Appended to the bot name when NODE_ENV is not production. */
export const LOCAL_BOT_NAME_SUFFIX = ' (Test)';

const PROFILE_TEXT = {
  name: 'bot-name',
  description: 'bot-description',
  about: 'bot-about',
} as const;

/** Menu button shown next to the message field. `commands` opens the command list. */
const MENU_BUTTON = { type: 'commands' } as const;

export interface BotProfilePaths {
  logoPath: string;
  photoStatePath: string;
}

export interface BotProfileSyncResult {
  updated: string[];
  warnings: string[];
}

interface PhotoState {
  sha256: string;
  fileUniqueId: string;
}

type ProfileApi = AppBot['api'];

type Command = { command: string; description: string };

export function sameCommands(left: readonly Command[], right: readonly Command[]): boolean {
  return (
    left.length === right.length &&
    left.every(
      (command, index) =>
        command.command === right[index]?.command &&
        command.description === right[index]?.description,
    )
  );
}

/**
 * Telegram returns the language-less value when a language has no value of its own.
 * If that shared value is about to change, write the language first so it does not follow the new default.
 */
export function shouldWriteLocalized<T>(
  current: T,
  desired: T,
  fallback: T,
  fallbackDesired: T | undefined,
  isDefaultLocale: boolean,
  equals: (left: T, right: T) => boolean,
): boolean {
  if (!equals(current, desired)) return true;
  if (isDefaultLocale || fallbackDesired === undefined) return false;
  return equals(current, fallback) && !equals(fallback, fallbackDesired);
}

/** Code points, not UTF-16 units: Telegram counts characters the same way for these fields. */
export function textLength(value: string): number {
  return [...value].length;
}

/** Keeps the suffix inside the name limit, and does not add it twice. */
export function botDisplayName(name: string, suffix: string): string {
  if (!suffix || name.endsWith(suffix)) return name;
  const room = BOT_PROFILE_LIMITS.name - textLength(suffix);
  const base = room > 0 ? [...name].slice(0, room).join('') : '';
  return `${base}${suffix}`;
}

/**
 * Reads the profile from Fluent and the logo file, asks Telegram what is set now,
 * and writes only the fields that differ. One failed call does not skip the rest.
 */
export async function syncBotProfile(
  api: ProfileApi,
  i18n: I18nService,
  paths: BotProfilePaths = { logoPath: BOT_PROFILE_LOGO, photoStatePath: BOT_PROFILE_PHOTO_STATE },
  nameSuffix = '',
): Promise<BotProfileSyncResult> {
  const updated: string[] = [];
  const warnings: string[] = [];

  await syncStrings(i18n, updated, warnings, {
    key: PROFILE_TEXT.name,
    max: BOT_PROFILE_LIMITS.name,
    noun: 'name',
    suffix: nameSuffix,
    get: (languageCode) => api.getMyName(lang(languageCode)).then((result) => result.name),
    set: (languageCode, value) =>
      languageCode ? api.setMyName(value, { language_code: languageCode }) : api.setMyName(value),
  });
  await syncStrings(i18n, updated, warnings, {
    key: PROFILE_TEXT.description,
    max: BOT_PROFILE_LIMITS.description,
    noun: 'description',
    get: (languageCode) =>
      api.getMyDescription(lang(languageCode)).then((result) => result.description),
    set: (languageCode, value) =>
      languageCode
        ? api.setMyDescription(value, { language_code: languageCode })
        : api.setMyDescription(value),
  });
  await syncStrings(i18n, updated, warnings, {
    key: PROFILE_TEXT.about,
    max: BOT_PROFILE_LIMITS.about,
    noun: 'about',
    get: (languageCode) =>
      api.getMyShortDescription(lang(languageCode)).then((result) => result.short_description),
    set: (languageCode, value) =>
      languageCode
        ? api.setMyShortDescription(value, { language_code: languageCode })
        : api.setMyShortDescription(value),
  });
  await syncCommandMenus(api, i18n, updated, warnings);
  await runStep(warnings, 'menu-button', async () => {
    const current = await api.getChatMenuButton();
    if (current.type === MENU_BUTTON.type) return;
    await api.setChatMenuButton({ menu_button: MENU_BUTTON });
    updated.push('menu-button');
  });
  await runStep(warnings, 'photo', () => syncPhoto(api, paths, updated, warnings));

  return { updated, warnings };
}

interface StringField {
  key: string;
  max: number;
  noun: string;
  suffix?: string;
  get: (languageCode?: Locale) => Promise<string>;
  set: (languageCode: Locale | undefined, value: string) => Promise<unknown>;
}

async function syncStrings(
  i18n: I18nService,
  updated: string[],
  warnings: string[],
  field: StringField,
): Promise<void> {
  const desired = new Map<Locale, string>();
  for (const locale of i18n.locales) {
    const value = botDisplayName(i18n.t(locale, field.key).trim(), field.suffix ?? '');
    const length = textLength(value);
    if (length === 0 || length > field.max) {
      warnings.push(`${locale} ${field.noun} is ${length} characters, limit is ${field.max}`);
      continue;
    }
    desired.set(locale, value);
  }

  await runStep(warnings, field.noun, async () => {
    const fallback = await field.get();
    const fallbackDesired = desired.get(DEFAULT_LOCALE);
    for (const locale of i18n.locales) {
      const value = desired.get(locale);
      if (value === undefined) continue;
      const current = await field.get(locale);
      if (
        !shouldWriteLocalized(
          current,
          value,
          fallback,
          fallbackDesired,
          locale === DEFAULT_LOCALE,
          (left, right) => left === right,
        )
      ) {
        continue;
      }
      await field.set(locale, value);
      updated.push(`${locale} ${field.noun}`);
    }
    if (fallbackDesired !== undefined && fallbackDesired !== fallback) {
      await field.set(undefined, fallbackDesired);
      updated.push(`default ${field.noun}`);
    }
  });
}

async function syncCommandMenus(
  api: ProfileApi,
  i18n: I18nService,
  updated: string[],
  warnings: string[],
): Promise<void> {
  const desired = new Map<Locale, Command[]>();
  for (const locale of i18n.locales) {
    desired.set(
      locale,
      MENU_COMMANDS.map((command) => ({
        command,
        description: i18n.t(locale, `command-${command}`).trim(),
      })),
    );
  }

  await runStep(warnings, 'commands', async () => {
    const fallback = await api.getMyCommands();
    const fallbackDesired = desired.get(DEFAULT_LOCALE);
    for (const locale of i18n.locales) {
      const commands = desired.get(locale);
      if (!commands) continue;
      const current = await api.getMyCommands(lang(locale));
      if (
        !shouldWriteLocalized(
          current,
          commands,
          fallback,
          fallbackDesired,
          locale === DEFAULT_LOCALE,
          sameCommands,
        )
      ) {
        continue;
      }
      await api.setMyCommands(commands, lang(locale));
      updated.push(`${locale} commands`);
    }
    if (fallbackDesired && !sameCommands(fallback, fallbackDesired)) {
      await api.setMyCommands(fallbackDesired);
      updated.push('default commands');
    }
  });
}

async function syncPhoto(
  api: ProfileApi,
  paths: BotProfilePaths,
  updated: string[],
  warnings: string[],
): Promise<void> {
  let bytes: Buffer;
  try {
    bytes = await readFile(paths.logoPath);
  } catch {
    return;
  }
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    warnings.push('logo must be a JPEG (logo.jpg)');
    return;
  }

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const me = await api.getMe();
  const remoteId = photoId(await api.getUserProfilePhotos(me.id, { limit: 1 }));
  const state = await readPhotoState(paths.photoStatePath);
  if (remoteId && state?.sha256 === sha256 && state.fileUniqueId === remoteId) return;

  await api.setMyProfilePhoto({ type: 'static', photo: new InputFile(bytes, 'logo.jpg') });
  const storedId = photoId(await api.getUserProfilePhotos(me.id, { limit: 1 }));
  if (!storedId) {
    warnings.push('photo uploaded, but Telegram returned no profile photo');
    return;
  }
  await writePhotoState(paths.photoStatePath, { sha256, fileUniqueId: storedId });
  updated.push('photo');
}

function photoId(photos: { photos: { file_unique_id: string }[][] }): string | undefined {
  const sizes = photos.photos[0];
  return sizes?.at(-1)?.file_unique_id;
}

async function readPhotoState(path: string): Promise<PhotoState | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'sha256' in parsed &&
      'fileUniqueId' in parsed &&
      typeof parsed.sha256 === 'string' &&
      typeof parsed.fileUniqueId === 'string'
    ) {
      return { sha256: parsed.sha256, fileUniqueId: parsed.fileUniqueId };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function writePhotoState(path: string, state: PhotoState): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(state)}\n`);
}

function lang(languageCode?: Locale): { language_code: Locale } | undefined {
  return languageCode ? { language_code: languageCode } : undefined;
}

async function runStep(warnings: string[], label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    warnings.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
