import { randomUUID } from 'node:crypto';
import type { ServersRepository } from '../../database/repositories/servers.repository';
import { XrayNodeError, type XrayNode, type XrayNodeClient } from './xray-node.client';
import { XrayService } from './xray.service';

const node: XrayNode = { code: 'nl', host: 'nl.example.com', apiPort: 440, apiKey: 'k' };
const PARAMS_OUT = ['PUBKEY\n', 'www.cloudflare.com\n', '443\n', 'abcd1234\n'];

describe('XrayService', () => {
  let run: jest.Mock<Promise<string[]>, [XrayNode, string[]]>;
  let markUnreachable: jest.Mock;
  let clearUnreachable: jest.Mock;
  let service: XrayService;

  beforeEach(() => {
    run = jest.fn((_node: XrayNode, cmds: string[]) =>
      Promise.resolve(cmds[0].startsWith('cat ') ? PARAMS_OUT : cmds.map(() => '')),
    );
    markUnreachable = jest.fn().mockResolvedValue(undefined);
    clearUnreachable = jest.fn().mockResolvedValue(undefined);
    service = new XrayService(
      { run } as unknown as XrayNodeClient,
      {
        markUnreachable,
        clearUnreachable,
      } as unknown as ServersRepository,
    );
  });

  it('reads and caches reality params', async () => {
    await expect(service.getRealityParams(node)).resolves.toEqual({
      publicKey: 'PUBKEY',
      serverName: 'www.cloudflare.com',
      port: 443,
      shortId: 'abcd1234',
    });
    await service.getRealityParams(node);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid reality params', async () => {
    run.mockResolvedValueOnce(['', 'x', 'not-a-port', '']);
    await expect(service.getRealityParams(node)).rejects.toThrow(/invalid reality params/);
  });

  it('addClient writes the user file and calls adu after a tolerant rmu', async () => {
    const id = randomUUID();
    await service.addClient(node, id);
    const cmds = run.mock.calls[1][1];
    expect(cmds[1]).toContain(`/xray/data/users/${id}.json`);
    expect(cmds[1]).toContain('"flow":"xtls-rprx-vision"');
    expect(cmds[1]).toContain('"port":443');
    expect(cmds[2]).toMatch(new RegExp(`rmu .*--tag=vless-in ${id} .*\\|\\| true$`));
    expect(cmds[3]).toBe(`xray api adu --server=127.0.0.1:10085 /xray/data/users/${id}.json`);
  });

  it('removeClient is idempotent and deletes the user file', async () => {
    const id = randomUUID();
    await service.removeClient(node, id);
    const cmds = run.mock.calls[0][1];
    expect(cmds[0]).toMatch(/\|\| true$/);
    expect(cmds[1]).toBe(`rm -f /xray/data/users/${id}.json`);
  });

  it('adds and removes several clients in one request', async () => {
    const ids = [randomUUID(), randomUUID()];
    await service.addClients(node, ids);
    const add = run.mock.calls[1][1];
    expect(add).toHaveLength(1 + 3 * ids.length);
    expect(add.filter((c) => c.startsWith('xray api adu'))).toHaveLength(2);

    await service.removeClients(node, ids);
    expect(run.mock.calls[2][1]).toHaveLength(2 * ids.length);
  });

  it('does not call the node for an empty batch', async () => {
    await service.addClients(node, []);
    await service.removeClients(node, []);
    expect(run).not.toHaveBeenCalled();
  });

  it('lists client ids from user files, ignoring anything else', async () => {
    const id = randomUUID();
    run.mockResolvedValueOnce([`${id}.json\nREADME\nnot-a-uuid.json\n`]);
    await expect(service.listClients(node)).resolves.toEqual([id]);
    expect(run.mock.calls[0][1][0]).toMatch(/^ls -1 \/xray\/data\/users .*\|\| true$/);
  });

  it.each(['not-a-uuid', "x'; rm -rf / #", ''])('refuses unsafe client id %p', async (id) => {
    await expect(service.addClient(node, id)).rejects.toThrow(/Invalid xray client id/);
    await expect(service.removeClient(node, id)).rejects.toThrow(/Invalid xray client id/);
    expect(run).not.toHaveBeenCalled();
  });

  it('pulls a visit batch and treats an empty buffer as nothing to store', async () => {
    run.mockResolvedValueOnce(['{"batchId":"abc"}\n']);
    await expect(service.pullVisits(node)).resolves.toBe('{"batchId":"abc"}');
    expect(run.mock.calls[0][1]).toEqual(['bash /xray/scripts/visit-pull.sh']);

    run.mockResolvedValueOnce(['\n']);
    await expect(service.pullVisits(node)).resolves.toBeNull();
  });

  it('queries user traffic and resets the node counters only when asked', async () => {
    run.mockResolvedValueOnce(['{"stat":[]}\n']);
    await expect(service.queryUserTraffic(node, true)).resolves.toBe('{"stat":[]}');
    expect(run.mock.calls[0][1]).toEqual([
      'xray api statsquery --server=127.0.0.1:10085 -reset=true 2>/dev/null',
    ]);

    run.mockResolvedValueOnce(['{"stat":[]}\n']);
    await service.queryUserTraffic(node, false);
    expect(run.mock.calls[1][1]).toEqual([
      'xray api statsquery --server=127.0.0.1:10085 2>/dev/null',
    ]);
  });

  it('acks a visit batch with the quiet node command', async () => {
    await service.ackVisits(node);
    expect(run.mock.calls[0][1]).toEqual(['bash /xray/scripts/visit-ack.sh']);
  });

  it('builds a vless reality link', async () => {
    const id = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
    const link = await service.buildVlessLink(node, id, '🇳🇱 Netherlands');
    const url = new URL(link);
    expect(url.protocol).toBe('vless:');
    expect(url.username).toBe(id);
    expect(url.host).toBe('nl.example.com:443');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      encryption: 'none',
      security: 'reality',
      sni: 'www.cloudflare.com',
      fp: 'firefox',
      pbk: 'PUBKEY',
      sid: 'abcd1234',
      type: 'tcp',
      headerType: 'none',
      flow: 'xtls-rprx-vision',
    });
    expect(decodeURIComponent(url.hash.slice(1))).toBe('🇳🇱 Netherlands');
  });

  it('records the first timeout and calls the same write again without the service clearing it', async () => {
    run.mockRejectedValue(new XrayNodeError('nl', 'timeout', 'slow'));
    await expect(service.listClients(node)).rejects.toMatchObject({ reason: 'timeout' });
    run.mockRejectedValue(new XrayNodeError('nl', 'unreachable', 'refused'));
    await expect(service.listClients(node)).rejects.toMatchObject({ reason: 'unreachable' });
    expect(markUnreachable).toHaveBeenCalledTimes(2);
    expect(markUnreachable).toHaveBeenCalledWith(node.host);
    expect(clearUnreachable).not.toHaveBeenCalled();
  });

  it.each(['unauthorized', 'command_failed', 'bad_response'] as const)(
    'clears the outage mark on HTTP answer %s',
    async (reason) => {
      run.mockRejectedValue(new XrayNodeError('nl', reason, 'no'));
      await expect(service.pullVisits(node)).rejects.toMatchObject({ reason });
      expect(clearUnreachable).toHaveBeenCalledWith(node.host);
      expect(markUnreachable).not.toHaveBeenCalled();
    },
  );

  it('clears the mark when the node answers, and a cache hit does not touch it', async () => {
    await service.getRealityParams(node);
    expect(clearUnreachable).toHaveBeenCalledTimes(1);
    clearUnreachable.mockClear();
    await service.getRealityParams(node);
    expect(run).toHaveBeenCalledTimes(1);
    expect(clearUnreachable).not.toHaveBeenCalled();
    expect(markUnreachable).not.toHaveBeenCalled();
  });
});
