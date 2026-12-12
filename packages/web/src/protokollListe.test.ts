import { describe, expect, it } from 'vitest';
import type { ProtokollArchivListeEintragDto, ProtokollListeEintragDto } from '@c4/shared';
import { protokollJahre, zeileId } from './protokollListe';

const app = (id: string, beginn: string) => ({ id, beginn }) as ProtokollListeEintragDto;
const archiv = (id: string, datum: string) =>
  ({ id, datum, titel: id, art: 'sitzung', seiten: 1 }) as ProtokollArchivListeEintragDto;

describe('protokollJahre', () => {
  it('mischt App und Archiv nach Datum und gruppiert nach Jahr, neueste zuerst', () => {
    const jahre = protokollJahre(
      [app('a1', '2025-03-10T18:00:00Z'), app('a2', '2024-12-01T18:00:00Z')],
      [archiv('x1', '2025-06-01'), archiv('x2', '2019-01-05')],
    );
    expect(jahre.map(([j]) => j)).toEqual(['2025', '2024', '2019']);
    expect(jahre[0]![1].map(zeileId)).toEqual(['archiv-x1', 'a1']);
  });

  it('liefert ohne Einträge nichts', () => {
    expect(protokollJahre([], [])).toEqual([]);
  });
});
