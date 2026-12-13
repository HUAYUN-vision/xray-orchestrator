import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import type { AppBot } from '../bot-context';
import { I18nService } from '../../i18n/i18n.service';
import { SUPPORTED_LOCALES } from '../../i18n/i18n.constants';
import {
  BOT_PROFILE_LIMITS,
  LOCAL_BOT_NAME_SUFFIX,
  botDisplayName,
  sameCommands,
  shouldWriteLocalized,
  syncBotProfile,
  textLength,
  type BotProfilePaths,
} from './bot-profile';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

const TEXTS: Record<string, Record<string, string>> = {
  ru: {
    'bot-name': 'Имя',
    'bot-description': 'Текст до старта',
    'bot-about': 'О боте',
    'command-start': 'Старт',
    'command-help': 'Справка',
    'command-language': 'Язык',
  },
  en: {
    'bot-name': 'Name',
    'bot-description': 'Text before start',
    'bot-about': 'About',
    'command-start': 'Start',
    'command-help': 'Help',
    'command-language': 'Language',
  },
};

interface Store {
  name: Record<string, string>;
  description: Record<string, string>;
  about: Record<string, string>;
  commands: Record<string, { command: string; description: string }[]>;
  menu: { type: string };
  photoId?: string;
  photoSets: number;
}

function i18nStub(texts: Record<string, Record<string, string>> = TEXTS): I18nService {
  return {
    locales: ['ru', 'en'],
    t: (locale: string, key: string) => texts[locale]?.[key] ?? key,
  } as unknown as I18nService;
}

function apiStub(store: Store): AppBot['api'] {
  const lang = (opts?: { language_code?: string }) => opts?.language_code ?? '';
  // A missing language slot falls back to the language-less value, as Telegram does.
  const read = <T>(slots: Record<string, T>, opts?: { language_code?: string }): T | undefined => {
    const code = lang(opts);
    if (code && !Object.prototype.hasOwnProperty.call(slots, code)) return slots[''];
    return slots[code];
  };
  return {
    getMyName: jest.fn((opts?: { language_code?: string }) =>
      Promise.resolve({ name: read(store.name, opts) ?? '' }),
    ),
    setMyName: jest.fn((name: string, opts?: { language_code?: string }) => {
      store.name[lang(opts)] = name;
      return Promise.resolve(true);
    }),
    getMyDescription: jest.fn((opts?: { language_code?: string }) =>
      Promise.resolve({ description: read(store.description, opts) ?? '' }),
    ),
    setMyDescription: jest.fn((description: string, opts?: { language_code?: string }) => {
      store.description[lang(opts)] = description;
      return Promise.resolve(true);
    }),
    getMyShortDescription: jest.fn((opts?: { language_code?: string }) =>
      Promise.resolve({ short_description: read(store.about, opts) ?? '' }),
    ),
    setMyShortDescription: jest.fn(
      (shortDescription: string, opts?: { language_code?: string }) => {
        store.about[lang(opts)] = shortDescription;
        return Promise.resolve(true);
      },
    ),
    getMyCommands: jest.fn((opts?: { language_code?: string }) =>
      Promise.resolve([...(read(store.commands, opts) ?? [])]),
    ),
    setMyCommands: jest.fn(
      (commands: { command: string; description: string }[], opts?: { language_code?: string }) => {
        store.commands[lang(opts)] = commands;
        return Promise.resolve(true);
      },
    ),
    getChatMenuButton: jest.fn(() => Promise.resolve(store.menu)),
    setChatMenuButton: jest.fn(({ menu_button }: { menu_button: { type: string } }) => {
      store.menu = menu_button;
      return Promise.resolve(true);
    }),
    getMe: jest.fn(() => Promise.resolve({ id: 7 })),
    getUserProfilePhotos: jest.fn(() =>
      Promise.resolve({
        total_count: store.photoId ? 1 : 0,
        photos: store.photoId ? [[{ file_unique_id: store.photoId }]] : [],
      }),
    ),
    setMyProfilePhoto: jest.fn(() => {
      store.photoSets += 1;
      store.photoId = `id-${store.photoSets}`;
      return Promise.resolve(true);
    }),
  } as unknown as AppBot['api'];
}

function filledStore(): Store {
  const ruCommands = [
    { command: 'start', description: 'Старт' },
    { command: 'help', description: 'Справка' },
    { command: 'language', description: 'Язык' },
  ];
  const enCommands = [
    { command: 'start', description: 'Start' },
    { command: 'help', description: 'Help' },
    { command: 'language', description: 'Language' },
  ];
  return {
    name: { '': 'Имя', ru: 'Имя', en: 'Name' },
    description: { '': 'Текст до старта', ru: 'Текст до старта', en: 'Text before start' },
    about: { '': 'О боте', ru: 'О боте', en: 'About' },
    commands: { '': ruCommands, ru: ruCommands, en: enCommands },
    menu: { type: 'commands' },
    photoSets: 0,
  };
}

describe('syncBotProfile', () => {
  let dir: string;
  let paths: BotProfilePaths;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'bot-profile-'));
    paths = {
      logoPath: join(dir, 'logo.jpg'),
      photoStatePath: join(dir, 'photo.json'),
    };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('does not call setters when Telegram already matches the dictionaries', async () => {
    const api = apiStub(filledStore());
    const result = await syncBotProfile(api, i18nStub(), paths);

    expect(result).toEqual({ updated: [], warnings: [] });
    expect(api.setMyName).not.toHaveBeenCalled();
    expect(api.setMyDescription).not.toHaveBeenCalled();
    expect(api.setMyShortDescription).not.toHaveBeenCalled();
    expect(api.setMyCommands).not.toHaveBeenCalled();
    expect(api.setChatMenuButton).not.toHaveBeenCalled();
    expect(api.setMyProfilePhoto).not.toHaveBeenCalled();
  });

  it('updates only the locale fields that differ, and the default slot for Russian', async () => {
    const store = filledStore();
    store.name.en = 'Old';
    store.description[''] = 'Старое приветствие';
    store.about.ru = 'Старое о боте';
    store.commands.en = [{ command: 'start', description: 'Go' }];
    store.menu = { type: 'default' };
    const api = apiStub(store);

    const result = await syncBotProfile(api, i18nStub(), paths);

    expect(result.updated).toEqual([
      'en name',
      'default description',
      'ru about',
      'en commands',
      'menu-button',
    ]);
    expect(result.warnings).toEqual([]);
    expect(api.setMyName).toHaveBeenCalledTimes(1);
    expect(api.setMyName).toHaveBeenCalledWith('Name', { language_code: 'en' });
    expect(api.setMyDescription).toHaveBeenCalledWith('Текст до старта');
    expect(api.setMyShortDescription).toHaveBeenCalledWith('О боте', { language_code: 'ru' });
    expect(api.setMyCommands).toHaveBeenCalledWith(
      [
        { command: 'start', description: 'Start' },
        { command: 'help', description: 'Help' },
        { command: 'language', description: 'Language' },
      ],
      { language_code: 'en' },
    );
    expect(api.setChatMenuButton).toHaveBeenCalledWith({ menu_button: { type: 'commands' } });
  });

  it('appends (Test) to every name outside production', async () => {
    const api = apiStub(filledStore());
    const result = await syncBotProfile(api, i18nStub(), paths, LOCAL_BOT_NAME_SUFFIX);

    expect(result.updated).toEqual(['ru name', 'en name', 'default name']);
    expect(api.setMyName).toHaveBeenCalledWith('Имя (Test)', { language_code: 'ru' });
    expect(api.setMyName).toHaveBeenCalledWith('Name (Test)', { language_code: 'en' });
    expect(api.setMyName).toHaveBeenCalledWith('Имя (Test)');
    expect(api.setMyDescription).not.toHaveBeenCalled();
  });

  it('does not rename when the test suffix is already set', async () => {
    const store = filledStore();
    store.name = { '': 'Имя (Test)', ru: 'Имя (Test)', en: 'Name (Test)' };
    const api = apiStub(store);

    const result = await syncBotProfile(api, i18nStub(), paths, LOCAL_BOT_NAME_SUFFIX);

    expect(result.updated).not.toContain('ru name');
    expect(api.setMyName).not.toHaveBeenCalled();
  });

  it('saves a translation before replacing the shared text it was inherited from', async () => {
    const store = filledStore();
    delete store.description.en;
    delete store.description.ru;
    store.description[''] = 'Text before start';
    const api = apiStub(store);

    await syncBotProfile(api, i18nStub(), paths);

    expect(api.setMyDescription).toHaveBeenCalledTimes(3);
    expect((api.setMyDescription as jest.Mock).mock.calls).toEqual([
      ['Текст до старта', { language_code: 'ru' }],
      ['Text before start', { language_code: 'en' }],
      ['Текст до старта'],
    ]);
  });

  it('skips an overlong field and still updates the others', async () => {
    const texts = structuredClone(TEXTS);
    texts.en['bot-about'] = 'x'.repeat(BOT_PROFILE_LIMITS.about + 1);
    const store = filledStore();
    store.name.en = '';
    const api = apiStub(store);

    const result = await syncBotProfile(api, i18nStub(texts), paths);

    expect(result.warnings).toEqual(['en about is 121 characters, limit is 120']);
    expect(result.updated).toContain('en name');
    expect(api.setMyShortDescription).not.toHaveBeenCalled();
  });

  it('keeps going when one Telegram call fails', async () => {
    const store = filledStore();
    store.name.ru = '';
    store.description.en = '';
    const api = apiStub(store);
    (api.getMyName as jest.Mock).mockRejectedValue(new Error('network'));

    const result = await syncBotProfile(api, i18nStub(), paths);

    expect(result.warnings).toEqual(['name: network']);
    expect(result.updated).toEqual(['en description']);
  });

  it('leaves the photo alone when logo.jpg is missing', async () => {
    const api = apiStub(filledStore());
    const result = await syncBotProfile(api, i18nStub(), paths);
    expect(result.updated).not.toContain('photo');
    expect(api.getMe).not.toHaveBeenCalled();
  });

  it('rejects a non-JPEG logo', async () => {
    await writeFile(paths.logoPath, Buffer.from('not a jpeg'));
    const api = apiStub(filledStore());
    const result = await syncBotProfile(api, i18nStub(), paths);
    expect(result.warnings).toEqual(['logo must be a JPEG (logo.jpg)']);
    expect(api.setMyProfilePhoto).not.toHaveBeenCalled();
  });

  it('uploads the logo when Telegram has another photo and remembers its id', async () => {
    await writeFile(paths.logoPath, JPEG);
    const store = filledStore();
    store.photoId = 'old';
    const api = apiStub(store);

    const result = await syncBotProfile(api, i18nStub(), paths);

    expect(result.updated).toEqual(['photo']);
    expect(api.setMyProfilePhoto).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(await readFile(paths.photoStatePath, 'utf8')) as {
      sha256: string;
      fileUniqueId: string;
    };
    expect(saved.fileUniqueId).toBe('id-1');
    expect(saved.sha256).toHaveLength(64);

    const again = await syncBotProfile(api, i18nStub(), paths);
    expect(again.updated).not.toContain('photo');
    expect(api.setMyProfilePhoto).toHaveBeenCalledTimes(1);
  });

  it('uploads again when the logo file changes', async () => {
    await writeFile(paths.logoPath, JPEG);
    const store = filledStore();
    const api = apiStub(store);
    await syncBotProfile(api, i18nStub(), paths);

    await writeFile(paths.logoPath, Buffer.from([0xff, 0xd8, 0xff, 0x00, 0xd9]));
    const again = await syncBotProfile(api, i18nStub(), paths);
    expect(again.updated).toContain('photo');
    expect(api.setMyProfilePhoto).toHaveBeenCalledTimes(2);
  });

  it('keeps the real dictionary strings inside Telegram limits', () => {
    const i18n = new I18nService();
    const limits = {
      'bot-name': BOT_PROFILE_LIMITS.name,
      'bot-description': BOT_PROFILE_LIMITS.description,
      'bot-about': BOT_PROFILE_LIMITS.about,
    } as const;
    for (const locale of SUPPORTED_LOCALES) {
      for (const [key, max] of Object.entries(limits)) {
        const value = i18n.t(locale, key).trim();
        expect(textLength(value)).toBeGreaterThan(0);
        expect(textLength(value)).toBeLessThanOrEqual(max);
        if (key !== 'bot-name') expect(value).toContain('@huayun_support');
      }
    }
  });
});

describe('botDisplayName', () => {
  it('adds the suffix once and keeps it inside 64 characters', () => {
    expect(botDisplayName('Huayun VPN', LOCAL_BOT_NAME_SUFFIX)).toBe('Huayun VPN (Test)');
    expect(botDisplayName('Huayun VPN (Test)', LOCAL_BOT_NAME_SUFFIX)).toBe('Huayun VPN (Test)');
    const long = 'Я'.repeat(BOT_PROFILE_LIMITS.name);
    const name = botDisplayName(long, LOCAL_BOT_NAME_SUFFIX);
    expect(textLength(name)).toBe(BOT_PROFILE_LIMITS.name);
    expect(name.endsWith(LOCAL_BOT_NAME_SUFFIX)).toBe(true);
  });
});

describe('shouldWriteLocalized', () => {
  const eq = (left: string, right: string) => left === right;

  it('writes a language before the shared text changes, even when the read value already matches', () => {
    expect(shouldWriteLocalized('Hello', 'Hello', 'Hello', 'Привет', false, eq)).toBe(true);
  });

  it('skips a language that already has its own text', () => {
    expect(shouldWriteLocalized('Hello', 'Hello', 'Привет', 'Новое', false, eq)).toBe(false);
  });

  it('skips the default locale when the shared text already matches', () => {
    expect(shouldWriteLocalized('Привет', 'Привет', 'Привет', 'Привет', true, eq)).toBe(false);
  });
});

describe('sameCommands', () => {
  it('compares command and description in order', () => {
    const commands = [{ command: 'start', description: 'Старт' }];
    expect(sameCommands(commands, [{ command: 'start', description: 'Старт' }])).toBe(true);
    expect(sameCommands(commands, [{ command: 'start', description: 'Start' }])).toBe(false);
    expect(sameCommands(commands, [])).toBe(false);
  });
});
