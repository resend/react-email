import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { loadStream } from '../../utils/load-stream';
import { checkLinks } from './check-links';
import { maxConcurrentFetches } from './quick-fetch';

describe('checkLinks() downloads', () => {
  let server: http.Server;
  let openResponses = 0;
  let mostOpenResponses = 0;

  beforeAll(async () => {
    server = http.createServer((_req, res) => {
      openResponses += 1;
      mostOpenResponses = Math.max(mostOpenResponses, openResponses);
      res.on('close', () => {
        openResponses -= 1;
      });
      res.write('a body that never ends');
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('stops downloading a page once its status is known', async () => {
    const { port } = server.address() as AddressInfo;
    const markup = Array.from(
      { length: maxConcurrentFetches * 4 },
      (_, index) => `<a href="http://localhost:${port}/${index}">link</a>`,
    ).join('');

    const statuses: string[] = [];
    for await (const { status } of loadStream(await checkLinks(markup))) {
      statuses.push(status);
    }

    expect(statuses).toEqual(
      Array.from({ length: maxConcurrentFetches * 4 }, () => 'warning'),
    );
    expect(mostOpenResponses).toBeLessThan(maxConcurrentFetches * 2);
    await vi.waitFor(() => expect(openResponses).toBe(0));
  });
});
