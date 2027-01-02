import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import ciiGrosshandel from '../../shared/src/eRechnung/fixtures/cii-en16931-grosshandel';
import { rechnungsmailParsen } from './rechnungsmailParsen';
import { makeApp } from './test/appTestHelfer';
import { rohMail, type TestAnhang } from './test/rechnungsmailHelfer';

const JETZT = new Date('2027-03-01T10:00:00Z');
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const PDF = Buffer.from('%PDF-1.7 rechnung');

/** Puts a mail into the fake inbox as the IMAP layer would deliver it. */
async function einwerfen(
  t: ReturnType<typeof makeApp>,
  uid: number,
  opts: Parameters<typeof rohMail>[0] = {},
) {
  const roh = await rohMail(opts);
  t.rechnungsmail.eingang.push(await rechnungsmailParsen(roh, uid));
  return roh;
}
const pdf = (name = 'RE.pdf', inhalt: Buffer = PDF): TestAnhang => ({
  filename: name,
  content: inhalt,
  contentType: 'application/pdf',
});

describe('rechnungsmailJob', () => {
  it('does nothing without a configured mailbox', async () => {
    const t = makeApp();
    t.rechnungsmail.eingerichtet = false;
    expect(await t.rechnungsmailAbrufen(JETZT)).toEqual({
      eingerichtet: false,
      neu: 0,
      doppelt: 0,
      fehler: null,
    });
  });

  it('files a mail with a PDF as draft `eingegangen`, archives raw mail and file, moves the mail', async () => {
    const t = makeApp();
    const roh = await einwerfen(t, 1, { betreff: 'Rechnung 42', anhaenge: [pdf()] });
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({ eingerichtet: true, neu: 1, doppelt: 0, fehler: null });
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e).toMatchObject({
      status: 'eingegangen',
      mail: { betreff: 'Rechnung 42', von: 'rechnung@lieferant.example' },
      mailSchluessel: `belege/eingang/${sha(roh)}.eml`,
      daten: {
        datei: {
          sha256: sha(PDF),
          schluessel: `belege/${sha(PDF)}.pdf`,
          typ: 'application/pdf',
          name: 'RE.pdf',
        },
      },
    });
    expect(e!.mail!.anhaenge).toEqual([
      { name: 'RE.pdf', typ: 'application/pdf', groesse: PDF.length, verwertet: true },
    ]);
    expect(t.archivBytes.has(`belege/eingang/${sha(roh)}.eml`)).toBe(true);
    expect(t.archivBytes.has(`belege/${sha(PDF)}.pdf`)).toBe(true);
    expect(t.rechnungsmail.verschoben).toEqual([1]);
    expect(t.rechnungsmail.eingang).toEqual([]);
    expect(t.rechnungsmailStand.status).toEqual({ letzterAbruf: JETZT, fehler: null });
    expect(t.rechnungsmailStand.belegtBis).toBeNull();
  });

  it('reads an e-invoice attachment and stores it with the draft', async () => {
    const t = makeApp();
    await einwerfen(t, 1, {
      anhaenge: [{ filename: 'RE.xml', content: ciiGrosshandel, contentType: 'text/xml' }],
    });
    await t.rechnungsmailAbrufen(JETZT);
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e!.daten.datei).toMatchObject({ typ: 'application/xml' });
    expect(e!.eRechnung).not.toBeNull();
    expect(e!.eRechnungPruefung).not.toBeNull();
  });

  it('makes one draft per attachment, ignores logos and recognises octet-stream PDFs', async () => {
    const t = makeApp();
    const zweites = Buffer.from('%PDF-1.7 zweite');
    await einwerfen(t, 1, {
      anhaenge: [
        {
          filename: 'logo.png',
          content: 'png',
          contentType: 'image/png',
          contentDisposition: 'inline',
          cid: 'l',
        },
        pdf(),
        { filename: 'zwei.pdf', content: zweites, contentType: 'application/octet-stream' },
      ],
    });
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r.neu).toBe(2);
    const liste = await t.finanzenFake.store.posteingang('offen');
    expect(liste.map((e) => e.daten.datei?.name).sort()).toEqual(['RE.pdf', 'zwei.pdf']);
    // The logo is listed in the mail but not used.
    expect(liste[0]!.mail!.anhaenge.map((a) => [a.name, a.verwertet]).sort()).toEqual([
      ['RE.pdf', true],
      ['logo.png', false],
      ['zwei.pdf', true],
    ]);
  });

  it('skips a file that is already a draft (any status) or a booked Beleg and logs it', async () => {
    const t = makeApp();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await einwerfen(t, 1, { anhaenge: [pdf()] });
    await t.rechnungsmailAbrufen(JETZT);
    const [erster] = await t.finanzenFake.store.posteingang('offen');
    await t.finanzenFake.store.posteingangVerwerfen(erster!.id, 'Privat', 'a', JETZT);
    // Same file again, in a new mail, while the first entry is discarded.
    await einwerfen(t, 2, { anhaenge: [pdf()] });
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({ neu: 0, doppelt: 1 });
    expect(await t.finanzenFake.store.posteingang('offen')).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('duplicate'));
    // The duplicate mail leaves the inbox, too.
    expect(t.rechnungsmail.verschoben).toEqual([1, 2]);
    log.mockRestore();
  });

  it('makes one entry for the same e-invoice twice in a mail (ZUGFeRD PDF plus XML), the PDF preferred', async () => {
    const t = makeApp();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const doc = await PDFDocument.create();
    doc.addPage();
    await doc.attach(Buffer.from(ciiGrosshandel), 'factur-x.xml', { mimeType: 'text/xml' });
    const zugferd = Buffer.from(await doc.save());
    await einwerfen(t, 1, {
      anhaenge: [
        { filename: 'RE.xml', content: ciiGrosshandel, contentType: 'text/xml' },
        { filename: 'RE.pdf', content: zugferd, contentType: 'application/pdf' },
      ],
    });
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({ neu: 1, doppelt: 0 });
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e!.daten.datei).toMatchObject({ name: 'RE.pdf', typ: 'application/pdf' });
    expect(e!.mail!.anhaenge.map((a) => [a.name, a.verwertet, a.gleicheERechnungWie])).toEqual([
      ['RE.xml', false, 'RE.pdf'],
      ['RE.pdf', true, undefined],
    ]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('same e-invoice'));
    // Only the kept file is archived.
    expect(t.archivBytes.has(`belege/${sha(Buffer.from(ciiGrosshandel))}.xml`)).toBe(false);
    log.mockRestore();
  });

  it('keeps two e-invoices with different numbers of one mail apart', async () => {
    const t = makeApp();
    await einwerfen(t, 1, {
      anhaenge: [
        { filename: 'a.xml', content: ciiGrosshandel, contentType: 'text/xml' },
        {
          filename: 'b.xml',
          content: ciiGrosshandel.replaceAll('RE-2026-04711', 'RE-2026-04712'),
          contentType: 'text/xml',
        },
      ],
    });
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(2);
  });

  it('makes one entry without file for a mail without usable attachment, once', async () => {
    const t = makeApp();
    const roh = await einwerfen(t, 1, { betreff: 'Frage', text: 'Wo ist meine Zahlung?' });
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(1);
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e).toMatchObject({
      daten: { datei: null },
      mail: { betreff: 'Frage', text: 'Wo ist meine Zahlung?' },
    });
    // The same raw mail again (e.g. moving failed): only moved, no second entry.
    t.rechnungsmail.eingang.push(await rechnungsmailParsen(roh, 2));
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(0);
    expect(await t.finanzenFake.store.posteingang('offen')).toHaveLength(1);
    expect(t.rechnungsmail.verschoben).toEqual([1, 2]);
  });

  it('handles at most 5 mails per run, the rest follows next time', async () => {
    const t = makeApp();
    for (let i = 1; i <= 7; i++)
      await einwerfen(t, i, { anhaenge: [pdf(`r${i}.pdf`, Buffer.from(`x${i}`))] });
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(5);
    expect(t.rechnungsmail.eingang.map((m) => m.uid)).toEqual([6, 7]);
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(2);
  });

  it('skips a run while another one holds the lease', async () => {
    const t = makeApp();
    await einwerfen(t, 1, { anhaenge: [pdf()] });
    t.rechnungsmailStand.belegtBis = new Date(JETZT.getTime() + 30_000);
    expect(await t.rechnungsmailAbrufen(JETZT)).toMatchObject({ neu: 0, laeuftSchon: true });
    expect(t.rechnungsmail.eingang).toHaveLength(1);
    // An expired lease does not block.
    t.rechnungsmailStand.belegtBis = new Date(JETZT.getTime() - 1);
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(1);
  });

  it('records a connection error in the status and throws nothing', async () => {
    const t = makeApp();
    t.rechnungsmail.fehler = 'Anmeldung am Postfach fehlgeschlagen.';
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({
      eingerichtet: true,
      neu: 0,
      fehler: 'Anmeldung am Postfach fehlgeschlagen.',
    });
    expect(t.rechnungsmailStand.status.fehler).toBe('Anmeldung am Postfach fehlgeschlagen.');
    expect(t.rechnungsmailStand.belegtBis).toBeNull();
  });

  it('keeps the mail in the inbox when storing fails and retries it next run', async () => {
    const t = makeApp();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await einwerfen(t, 1, { anhaenge: [pdf()] });
    const echt = t.finanzenFake.store.eingangAnlegen;
    t.finanzenFake.store.eingangAnlegen = async () => {
      throw new Error('db down');
    };
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({ neu: 0, fehler: null });
    expect(t.rechnungsmail.eingang).toHaveLength(1);
    expect(t.rechnungsmailStand.status.fehler).toMatch(/nicht gespeichert/);
    t.finanzenFake.store.eingangAnlegen = echt;
    expect((await t.rechnungsmailAbrufen(JETZT)).neu).toBe(1);
    expect(t.rechnungsmailStand.status.fehler).toBeNull();
    err.mockRestore();
  });

  it('only logs a failed move and reports it in the status', async () => {
    const t = makeApp();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await einwerfen(t, 1, { anhaenge: [pdf()] });
    t.rechnungsmail.verschiebenFehler = true;
    const r = await t.rechnungsmailAbrufen(JETZT);
    expect(r).toMatchObject({ neu: 1, fehler: null });
    expect(t.rechnungsmailStand.status.fehler).toMatch(/verschoben/);
    // The next run finds the file again (duplicate) and does not file it twice.
    t.rechnungsmail.verschiebenFehler = false;
    expect(await t.rechnungsmailAbrufen(JETZT)).toMatchObject({ neu: 0, doppelt: 1 });
    expect(t.rechnungsmail.eingang).toEqual([]);
    err.mockRestore();
  });

  it('keeps the hint about unreadable mails until the folder is empty', async () => {
    const t = makeApp();
    t.rechnungsmail.fehlerhaft = 1;
    await t.rechnungsmailAbrufen(JETZT);
    expect(t.rechnungsmailStand.status.fehler).toBe(
      '1 Mail konnte nicht gelesen werden und liegt im Postfach im Ordner „Fehlerhaft“. Bearbeite sie dort und lösche oder verschiebe sie, dann verschwindet dieser Hinweis.',
    );
    t.rechnungsmail.fehlerhaft = 3;
    await t.rechnungsmailAbrufen(JETZT);
    expect(t.rechnungsmailStand.status.fehler).toMatch(/^3 Mails konnten .* und liegen /);
    t.rechnungsmail.fehlerhaft = 0;
    await t.rechnungsmailAbrufen(JETZT);
    expect(t.rechnungsmailStand.status.fehler).toBeNull();
  });

  it('prefers a current problem over the hint about unreadable mails', async () => {
    const t = makeApp();
    t.rechnungsmail.fehlerhaft = 1;
    t.rechnungsmail.uebersprungen = 1;
    await t.rechnungsmailAbrufen(JETZT);
    expect(t.rechnungsmailStand.status.fehler).toMatch(/bleibt im Posteingang/);
  });

  it('makes one entry for the same file attached twice, also on a retry', async () => {
    const t = makeApp();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await einwerfen(t, 1, { anhaenge: [pdf('a.pdf'), pdf('b.pdf')] });
    t.rechnungsmail.verschiebenFehler = true;
    expect(await t.rechnungsmailAbrufen(JETZT)).toMatchObject({ neu: 1, doppelt: 1 });
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e!.daten.datei?.name).toBe('a.pdf');
    expect(e!.mail!.anhaenge.map((a) => [a.name, a.verwertet])).toEqual([
      ['a.pdf', true],
      ['b.pdf', false],
    ]);
    t.rechnungsmail.verschiebenFehler = false;
    expect(await t.rechnungsmailAbrufen(JETZT)).toMatchObject({ neu: 0, doppelt: 2 });
    expect(await t.finanzenFake.store.posteingang('offen')).toHaveLength(1);
    log.mockRestore();
    err.mockRestore();
  });

  it('makes one entry for the same XML e-invoice attached twice', async () => {
    const t = makeApp();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const xml = (filename: string) => ({
      filename,
      content: ciiGrosshandel,
      contentType: 'text/xml',
    });
    await einwerfen(t, 1, { anhaenge: [xml('a.xml'), xml('b.xml')] });
    expect(await t.rechnungsmailAbrufen(JETZT)).toMatchObject({ neu: 1, doppelt: 1 });
    const [e] = await t.finanzenFake.store.posteingang('offen');
    expect(e!.mail!.anhaenge.map((a) => [a.name, a.verwertet, a.gleicheERechnungWie])).toEqual([
      ['a.xml', true, undefined],
      ['b.xml', false, undefined],
    ]);
    log.mockRestore();
  });

  describe('Push', () => {
    async function mitPush(t: ReturnType<typeof makeApp>) {
      for (const sub of ['a', 'r'])
        await t.push.store.aboSpeichern(sub, {
          endpoint: `https://push.example/${sub}`,
          keys: { p256dh: 'p', auth: 'a' },
        });
      t.posten.inhaberMitRecht.mockResolvedValue(['r']);
      t.userAdmin.rollen.mockResolvedValue(new Map([['a', ['admin']]]));
    }

    it('sends one push per run with the number to the holders of finanzen:buchen', async () => {
      const t = makeApp();
      await mitPush(t);
      await einwerfen(t, 1, { anhaenge: [pdf('a.pdf', Buffer.from('1'))] });
      await einwerfen(t, 2, { anhaenge: [pdf('b.pdf', Buffer.from('2'))] });
      await einwerfen(t, 3, { betreff: 'ohne' });
      await t.rechnungsmailAbrufen(JETZT);
      expect(t.gesendet.map((g) => g.endpoint).sort()).toEqual([
        'https://push.example/a',
        'https://push.example/r',
      ]);
      expect(t.gesendet[0]).toMatchObject({
        titel: '3 neue Rechnungen im Posteingang',
        url: '/app/finanzen/belege?reiter=posteingang',
      });
    });

    it('sends nothing without new entries', async () => {
      const t = makeApp();
      await mitPush(t);
      await t.rechnungsmailAbrufen(JETZT);
      await einwerfen(t, 1, { anhaenge: [pdf()] });
      await t.rechnungsmailAbrufen(JETZT);
      t.gesendet.length = 0;
      await einwerfen(t, 2, { anhaenge: [pdf()] }); // duplicate
      await t.rechnungsmailAbrufen(JETZT);
      expect(t.gesendet).toEqual([]);
    });
  });
});
