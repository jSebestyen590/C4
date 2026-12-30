import type { Finanzarchiv } from './finanzarchiv';

/** The whole object of the archive as a Buffer (throws when it is missing). */
export async function archivBytesLesen(
  archiv: Pick<Finanzarchiv, 'lesenStream'>,
  schluessel: string,
): Promise<Buffer> {
  const teile: Buffer[] = [];
  for await (const teil of await archiv.lesenStream(schluessel))
    teile.push(Buffer.from(teil as Uint8Array));
  return Buffer.concat(teile);
}
