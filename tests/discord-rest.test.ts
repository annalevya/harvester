import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// Charger undici 8 AVANT d'envoyer, comme en production (webhook.service) :
// c'est ce chargement qui remplace le dispatcher global partagé avec la copie
// d'undici 6 de discord.js.
import 'undici';
import { REST } from 'discord.js';
import { discordMakeRequest } from '../src/discord-rest';

interface Received {
  contentType: string | undefined;
  body: Buffer;
}

function readAll(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

describe('envoi de pièces jointes à Discord', () => {
  let server: Server;
  let api: string;
  const received: Received[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      void readAll(req).then((body) => {
        received.push({ contentType: req.headers['content-type'], body });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('envoie une image en multipart malgré les deux copies d’undici', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const rest = new REST({ api, retries: 0, makeRequest: discordMakeRequest }).setToken('jeton');

    await rest.post('/channels/1/messages', {
      body: { content: 'ma ferme' },
      files: [{ name: 'ferme.png', data: png }],
    });

    expect(received).toHaveLength(1);
    const [request] = received;
    expect(request?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    const text = request?.body.toString('latin1') ?? '';
    expect(text).toContain('filename="ferme.png"');
    expect(text).toContain('"content":"ma ferme"');
    expect(request?.body.includes(png)).toBe(true);
  });

  it('laisse passer les requêtes sans fichier telles quelles', async () => {
    received.length = 0;
    const rest = new REST({ api, retries: 0, makeRequest: discordMakeRequest }).setToken('jeton');

    await rest.post('/channels/1/messages', { body: { content: 'bonjour' } });

    expect(received[0]?.contentType).toBe('application/json');
    expect(received[0]?.body.toString()).toBe('{"content":"bonjour"}');
  });
});
