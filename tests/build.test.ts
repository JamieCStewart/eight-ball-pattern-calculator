import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, expect, test } from 'vitest';

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
};

let dist: string;
let server: Server;
let origin: string;

/** A plain file server: no redirects, no fallbacks, no special headers. */
beforeAll(async () => {
  dist = await mkdtemp(join(tmpdir(), 'eight-ball-dist-'));
  await build({ logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
  server = createServer((request, response) => {
    // The same files are mounted at / and at /some/folder/.
    const path = (request.url ?? '/')
      .replace(/^\/some\/folder\//, '/')
      .replace(/\/$/, '/index.html');
    readFile(join(dist, path)).then(
      (body) => response.writeHead(200, { 'content-type': MIME[extname(path)] ?? '' }).end(body),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(async () => {
  server.close();
  await rm(dist, { recursive: true, force: true });
});

test.each(['/', '/some/folder/'])('ARC-1, ARC-2: the build loads when served at %s', async (at) => {
  const page = await fetch(origin + at);
  expect(page.status).toBe(200);
  const html = await page.text();
  const links = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1] ?? '')
    .filter((link) => !link.startsWith('data:'));
  expect(links.some((link) => link.endsWith('.js'))).toBe(true);
  expect(links.some((link) => link.endsWith('.css'))).toBe(true);
  for (const link of links) {
    const url = new URL(link, origin + at);
    expect(url.href.startsWith(origin + at), `${link} stays inside ${at}`).toBe(true);
    const asset = await fetch(url);
    expect(asset.status, link).toBe(200);
    expect(asset.headers.get('content-type'), link).toBe(MIME[extname(url.pathname)]);
  }
});
