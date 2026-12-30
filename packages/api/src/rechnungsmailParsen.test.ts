import { describe, expect, it } from 'vitest';
import { anhangTyp, rechnungsmailParsen, verwertbareAnhaenge } from './rechnungsmailParsen';
import { rohMail } from './test/rechnungsmailHelfer';

const PDF = Buffer.from('%PDF-1.7 test');

describe('rechnungsmailParsen', () => {
  it('reads head, text and attachments of a raw mail', async () => {
    const roh = await rohMail({
      betreff: 'Rechnung 42',
      text: 'Hallo',
      anhaenge: [{ filename: 'RE-42.pdf', content: PDF, contentType: 'application/pdf' }],
    });
    const mail = await rechnungsmailParsen(roh, 7);
    expect(mail).toMatchObject({
      uid: 7,
      betreff: 'Rechnung 42',
      text: 'Hallo',
      vonAdresse: 'rechnung@lieferant.example',
      vonName: 'Lieferant GmbH',
    });
    expect(mail.roh).toBe(roh);
    expect(mail.anhaenge).toMatchObject([
      { name: 'RE-42.pdf', typ: 'application/pdf', disposition: 'attachment' },
    ]);
    expect(mail.anhaenge[0]!.inhalt.equals(PDF)).toBe(true);
  });
});

describe('attachment names', () => {
  it('never is blank and has no control characters (storing the draft would fail)', async () => {
    const datei = (filename: string) => ({
      filename,
      content: PDF,
      contentType: 'application/pdf',
    });
    const roh = await rohMail({ anhaenge: [datei('   '), datei('R\u0000E.pdf')] });
    const mail = await rechnungsmailParsen(roh, 1);
    expect(mail.anhaenge.map((a) => a.name)).toEqual(['Anhang', 'RE.pdf']);
  });
});

describe('verwertbareAnhaenge', () => {
  const anhang = (name: string, typ: string, disposition: string | null = 'attachment') => ({
    name,
    typ,
    inhalt: PDF,
    disposition,
  });

  it('keeps PDF and XML, also text/xml normalised', () => {
    const liste = verwertbareAnhaenge([
      anhang('a.pdf', 'application/pdf'),
      anhang('b.xml', 'text/xml'),
      anhang('c.xml', 'application/xml', 'inline'),
    ]);
    expect(liste.map((a) => a.typ)).toEqual([
      'application/pdf',
      'application/xml',
      'application/xml',
    ]);
  });

  it('recognises octet-stream by its extension', () => {
    expect(anhangTyp({ name: 'Rechnung.PDF', typ: 'application/octet-stream' })).toBe(
      'application/pdf',
    );
    expect(anhangTyp({ name: 'x.xml', typ: '' })).toBe('application/xml');
    expect(anhangTyp({ name: 'foto.jpeg', typ: 'application/octet-stream' })).toBe('image/jpeg');
    expect(anhangTyp({ name: 'x.zip', typ: 'application/octet-stream' })).toBeNull();
    // A known other type is not rescued by a .pdf name.
    expect(anhangTyp({ name: 'x.pdf', typ: 'application/zip' })).toBeNull();
  });

  it('ignores inline images (signature logos) but keeps image attachments', () => {
    const liste = verwertbareAnhaenge([
      anhang('logo.png', 'image/png', 'inline'),
      anhang('logo2.png', 'image/png', null),
      anhang('scan.jpg', 'image/jpeg', 'attachment'),
    ]);
    expect(liste.map((a) => a.name)).toEqual(['scan.jpg']);
  });

  it('ignores empty, too large and unknown files', () => {
    const gross = Buffer.alloc(20 * 1024 * 1024 + 1);
    const liste = verwertbareAnhaenge([
      {
        name: 'leer.pdf',
        typ: 'application/pdf',
        inhalt: Buffer.alloc(0),
        disposition: 'attachment',
      },
      { name: 'gross.pdf', typ: 'application/pdf', inhalt: gross, disposition: 'attachment' },
      anhang(
        'notiz.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
      anhang('ok.pdf', 'application/pdf'),
    ]);
    expect(liste.map((a) => a.name)).toEqual(['ok.pdf']);
  });

  it('parses a real mail: logo inline, octet-stream PDF, XML', async () => {
    const roh = await rohMail({
      anhaenge: [
        {
          filename: 'logo.png',
          content: Buffer.from('png'),
          contentType: 'image/png',
          contentDisposition: 'inline',
          cid: 'logo',
        },
        { filename: 'RE.pdf', content: PDF, contentType: 'application/octet-stream' },
        { filename: 'RE.xml', content: '<a/>', contentType: 'text/xml' },
      ],
    });
    const mail = await rechnungsmailParsen(roh, 1);
    expect(verwertbareAnhaenge(mail.anhaenge).map((a) => `${a.name}:${a.typ}`)).toEqual([
      'RE.pdf:application/pdf',
      'RE.xml:application/xml',
    ]);
  });
});
