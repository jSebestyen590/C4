import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRechnungsMail } from './rechnungsmail';
import { rohMail } from './test/rechnungsmailHelfer';

// The IMAP side of the Rechnungs-Mail against an in-memory server in place of `imapflow`.

const server = vi.hoisted(() => ({
  inbox: new Map<number, { source: Buffer; size?: number; haengt?: boolean }>(),
  /** Folder path -> UIDs; the inbox is kept in `inbox`. */
  ordner: new Map<string, number[]>(),
  verschiebenFehler: false,
  verbindungsFehler: false,
}));

vi.mock('./secrets', () => ({
  createSecretLeser: () => async () => ({
    adresse: 'rechnung@example.org',
    benutzer: 'u',
    passwort: 'p',
    imapHost: 'imap.example.org',
    imapPort: 993,
    imapTls: true,
    ordnerEingang: 'INBOX',
    ordnerVerarbeitet: 'Verarbeitet',
    ordnerFehlerhaft: 'Fehlerhaft',
  }),
}));

vi.mock('imapflow', () => ({
  ImapFlow: class {
    private abbrechen: ((err: Error) => void)[] = [];
    async connect() {}
    async logout() {}
    close() {
      for (const reject of this.abbrechen.splice(0)) reject(new Error('Connection not available'));
    }
    async getMailboxLock() {
      return { release() {} };
    }
    async search() {
      return [...server.inbox.keys()];
    }
    async fetchOne(uid: string, was: { size?: boolean; source?: boolean }) {
      const m = server.inbox.get(Number(uid))!;
      if (was.size) return { size: 'size' in m ? m.size : m.source.length };
      if (server.verbindungsFehler) throw new Error('ECONNRESET');
      if (m.haengt) return new Promise((_, reject) => this.abbrechen.push(reject));
      return { source: m.source };
    }
    async list() {
      return ['INBOX', ...server.ordner.keys()].map((path) => ({ path, delimiter: '/' }));
    }
    async mailboxCreate(pfad: string) {
      server.ordner.set(pfad, []);
    }
    async status(pfad: string) {
      return { messages: server.ordner.get(pfad)!.length };
    }
    async messageMove(uids: string, ziel: string) {
      // imapflow reports a failed MOVE as `false`.
      if (server.verschiebenFehler) return false;
      for (const uid of uids.split(',').map(Number)) {
        server.inbox.delete(uid);
        server.ordner.get(ziel)!.push(uid);
      }
      return {};
    }
  },
}));

const MB = 1024 * 1024;
const mail = () => createRechnungsMail({ region: 'x', secretArn: 'arn' });
const abrufen = () => mail().abrufen(5, 100);
let roh: Buffer;

beforeEach(async () => {
  server.inbox.clear();
  server.ordner.clear();
  server.verschiebenFehler = false;
  server.verbindungsFehler = false;
  roh = await rohMail({ betreff: 'ok' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** A mail whose source makes the parser throw. */
const kaputt = () => ({ source: { kaputt: true } as unknown as Buffer, size: 10 });

describe('abrufen', () => {
  it('moves a large mail whose download hangs into "Fehlerhaft"', async () => {
    server.inbox.set(1, { source: roh, size: 2 * MB, haengt: true });
    server.inbox.set(2, { source: roh });
    const r = await abrufen();
    expect(r).toMatchObject({ mails: [], fehlerhaft: 1, ordnerFehlerhaft: 'Fehlerhaft' });
    expect(server.ordner.get('Fehlerhaft')).toEqual([1]);
    // The next run gets the others.
    expect((await abrufen()).mails.map((m) => m.uid)).toEqual([2]);
  });

  it.each([
    ['small', 1000],
    ['of unknown size', undefined],
  ])('leaves a hanging mail that is %s and fails', async (_, size) => {
    server.inbox.set(1, { source: roh, size, haengt: true });
    await expect(abrufen()).rejects.toThrow('Zeitüberschreitung');
    expect([...server.inbox.keys()]).toEqual([1]);
    expect(server.ordner.size).toBe(0);
  });

  it('fails when the hanging large mail cannot be moved', async () => {
    server.inbox.set(1, { source: roh, size: 2 * MB, haengt: true });
    server.verschiebenFehler = true;
    await expect(abrufen()).rejects.toThrow('Zeitüberschreitung');
  });

  it('returns the mails already loaded when a later one hangs', async () => {
    server.inbox.set(1, { source: roh });
    server.inbox.set(2, { source: roh, size: 2 * MB, haengt: true });
    const r = await abrufen();
    expect(r.mails.map((m) => m.uid)).toEqual([1]);
    expect([...server.inbox.keys()]).toEqual([1, 2]);
  });

  it('moves unreadable mails first and keeps a large mail that hangs after them', async () => {
    server.inbox.set(1, kaputt());
    server.inbox.set(2, { source: roh, size: 2 * MB, haengt: true });
    expect(await abrufen()).toMatchObject({ mails: [], fehlerhaft: 1 });
    expect(server.ordner.get('Fehlerhaft')).toEqual([1]);
    expect([...server.inbox.keys()]).toEqual([2]);
  });

  it('moves unparsable and too large mails into "Fehlerhaft"', async () => {
    server.inbox.set(1, kaputt());
    server.inbox.set(2, { source: roh, size: 31 * MB });
    server.inbox.set(3, { source: roh });
    const r = await abrufen();
    expect(r.mails.map((m) => m.uid)).toEqual([3]);
    expect(r).toMatchObject({ uebersprungen: 0, fehlerhaft: 2 });
    expect(server.ordner.get('Fehlerhaft')).toEqual([1, 2]);
  });

  it('still returns the readable mails when moving fails', async () => {
    server.inbox.set(1, kaputt());
    server.inbox.set(2, { source: roh });
    server.verschiebenFehler = true;
    const r = await abrufen();
    expect(r.mails.map((m) => m.uid)).toEqual([2]);
    expect(r).toMatchObject({ uebersprungen: 1, fehlerhaft: 0 });
    expect([...server.inbox.keys()]).toEqual([1, 2]);
  });

  it('counts what lies in "Fehlerhaft" without creating the folder', async () => {
    expect((await abrufen()).fehlerhaft).toBe(0);
    expect(server.ordner.size).toBe(0);
    server.ordner.set('INBOX/Fehlerhaft', [7, 8]);
    expect((await abrufen()).fehlerhaft).toBe(2);
  });

  it('still fails on a connection error and moves nothing', async () => {
    server.inbox.set(1, { source: roh, size: 2 * MB });
    server.verbindungsFehler = true;
    await expect(abrufen()).rejects.toThrow('ECONNRESET');
    expect(server.ordner.size).toBe(0);
  });
});

describe('verschieben', () => {
  it('moves processed mails and reports a failed move', async () => {
    server.inbox.set(1, { source: roh });
    server.verschiebenFehler = true;
    await expect(mail().verschieben([1])).rejects.toThrow('Verarbeitet');
    server.verschiebenFehler = false;
    await mail().verschieben([1]);
    expect(server.ordner.get('Verarbeitet')).toEqual([1]);
  });
});
