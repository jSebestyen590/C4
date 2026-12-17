import MailComposer from 'nodemailer/lib/mail-composer';

export interface TestAnhang {
  filename: string;
  content: Buffer | string;
  contentType?: string;
  contentDisposition?: 'attachment' | 'inline';
  cid?: string;
}

/** A raw RFC 822 mail with attachments, built like a mail client would. */
export function rohMail(opts: {
  betreff?: string;
  von?: string;
  text?: string;
  messageId?: string;
  anhaenge?: TestAnhang[];
}): Promise<Buffer> {
  const komponist = new MailComposer({
    from: opts.von ?? 'Lieferant GmbH <rechnung@lieferant.example>',
    to: 'rechnung@c4-leipzig.de',
    subject: opts.betreff ?? 'Ihre Rechnung',
    text: opts.text ?? 'Anbei die Rechnung.',
    messageId: opts.messageId ?? `<${crypto.randomUUID()}@lieferant.example>`,
    attachments: opts.anhaenge ?? [],
  });
  return new Promise((resolve, reject) =>
    komponist.compile().build((err, msg) => (err ? reject(err) : resolve(msg))),
  );
}
