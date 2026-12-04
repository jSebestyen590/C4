import { describe, expect, it } from 'vitest';
import { createFakeFinanzenStore } from './finanzen.fake';

describe('artikelAnlegen', () => {
  it('legt einen Artikel an und gibt bei bekanntem Namen die vorhandene id zurück', async () => {
    const { store } = createFakeFinanzenStore();
    const a = await store.artikelAnlegen({ name: 'Club Mate', steuersatzArt: 'regel' }, 'a');
    expect(a.neu).toBe(true);
    const b = await store.artikelAnlegen(
      { name: '  club mate ', steuersatzArt: 'ermaessigt' },
      'a',
    );
    expect(b).toEqual({ id: a.id, neu: false });
    const liste = await store.artikel();
    expect(liste.filter((x) => x.id === a.id)).toHaveLength(1);
    expect(liste.find((x) => x.id === a.id)?.steuersatzArt).toBe('regel');
  });
});
