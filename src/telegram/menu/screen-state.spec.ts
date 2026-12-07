import { Currency } from '../../database/enums';
import { parseCommand } from './screen-state';

const ID = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';

describe('parseCommand', () => {
  it.each([
    ['h', { c: 'home' }],
    ['b', { c: 'tariffs' }],
    [`t:${ID}`, { c: 'pay', tariffId: ID }],
    [`k:${ID}`, { c: 'key', keyId: ID }],
    [`l:${ID}`, { c: 'link', keyId: ID }],
    ['d', { c: 'topup' }],
    ['d:w', { c: 'topupMethod', method: 'wechat' }],
    ['d:y', { c: 'topupMethod', method: 'yookassa' }],
    ['d:c', { c: 'topupMethod', method: 'crypto' }],
    ['d:ton', { c: 'topupChain', network: 'ton' }],
    ['d:ethereum', { c: 'topupChain', network: 'ethereum' }],
    ['d:tron', { c: 'topupChain', network: 'tron' }],
    ['d:rub:300', { c: 'invoice', currency: Currency.RUB, amount: '300' }],
    ['d:cny:99.5', { c: 'invoice', currency: Currency.CNY, amount: '99.5' }],
    [
      'd:usdt:10:ethereum',
      { c: 'invoice', currency: Currency.USDT, amount: '10', network: 'ethereum' },
    ],
    [
      `p:${ID}:usdt:12345:2.41`,
      { c: 'buy', tariffId: ID, currency: Currency.USDT, seqno: 12345, amount: '2.41' },
    ],
    ['try', { c: 'trial' }],
    [`rn:${ID}`, { c: 'renewTariffs', keyId: ID }],
    [`rt:${ID}`, { c: 'renewPay', tariffId: ID }],
    [
      `rx:${ID}:rub:7:199.00`,
      { c: 'renew', tariffId: ID, currency: Currency.RUB, seqno: 7, amount: '199.00' },
    ],
    [`rm:${ID}`, { c: 'deleteAsk', keyId: ID }],
    [`rm!:${ID}`, { c: 'delete', keyId: ID }],
  ])('%s', (data, expected) => {
    expect(parseCommand(data)).toEqual(expected);
  });

  it('a purchase command fits the 64-byte request limit', () => {
    expect(Buffer.byteLength(`p:${ID}:usdt:999999999:999999.99`)).toBeLessThanOrEqual(64);
    expect(Buffer.byteLength(`rx:${ID}:usdt:999999999:999999.99`)).toBeLessThanOrEqual(64);
  });

  it.each([
    '',
    'x',
    `t:${ID.toUpperCase()}`,
    `k:${ID}x`,
    `l:${ID}x`,
    'd:usd:100',
    'd:usdt:10',
    'd:rub:10:ton',
    'd:rub:1.234',
    'd:rub:',
    `p:${ID}:eur:1:1`,
    `p:${ID}:rub:1:1.001`,
    `p:${ID}:rub:-1:1`,
    `p:not-a-uuid:rub:1:1`,
  ])('rejects %p', (data) => {
    expect(parseCommand(data)).toBeNull();
  });
});
