import { Logger } from '@nestjs/common';
import { I18nService } from '../../i18n/i18n.service';
import type { AppBot } from '../bot-context';
import { CommandsHandler } from './commands.handler';
import { makeCtx } from '../../../test/helpers/make-ctx';

describe('CommandsHandler', () => {
  const i18n = new I18nService();
  const handler = new CommandsHandler();

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('/help lists the commands', async () => {
    const { ctx, reply } = makeCtx(i18n);
    await handler.help(ctx);
    const text = reply.mock.calls[0][0];
    expect(text).toContain('/start');
    expect(text).toContain('/language');
  });

  it('registers /help on the bot (/start belongs to the widget)', () => {
    const command = jest.fn<void, [string, unknown]>();
    handler.register({ command } as unknown as AppBot);
    expect(command.mock.calls.map((c) => c[0])).toEqual(['help']);
  });
});
