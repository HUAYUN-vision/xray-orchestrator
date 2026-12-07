/** DI token for the grammY `Bot` instance. */
export const BOT = Symbol('BOT');

/** DI token for the list of handlers registered on the bot. */
export const BOT_HANDLERS = Symbol('BOT_HANDLERS');

/** Update types the bot subscribes to. */
export const ALLOWED_UPDATES: readonly string[] = ['message', 'callback_query'];
