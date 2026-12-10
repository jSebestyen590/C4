import { describe, expect, it } from 'vitest';
import { abstreichMeldung, SeriellWarteschlange, tasteGesperrt } from './abstreichLogik';

describe('SeriellWarteschlange', () => {
  it('runs tasks in order, one at a time', async () => {
    const q = new SeriellWarteschlange();
    const log: string[] = [];
    let laeuft = 0;
    const aufgabe = (name: string, ms: number) => async () => {
      laeuft++;
      expect(laeuft).toBe(1);
      await new Promise((r) => setTimeout(r, ms));
      log.push(name);
      laeuft--;
      return name;
    };
    const ergebnisse = await Promise.all([
      q.einreihen(aufgabe('a', 20)),
      q.einreihen(aufgabe('b', 1)),
      q.einreihen(aufgabe('c', 5)),
    ]);
    expect(log).toEqual(['a', 'b', 'c']);
    expect(ergebnisse).toEqual(['a', 'b', 'c']);
  });

  it('continues after a failed task', async () => {
    const q = new SeriellWarteschlange();
    const fehler = q.einreihen(() => Promise.reject(new Error('x')));
    const ok = q.einreihen(() => Promise.resolve(1));
    await expect(fehler).rejects.toThrow('x');
    await expect(ok).resolves.toBe(1);
  });
});

describe('abstreichMeldung', () => {
  it('names a single amount', () => {
    expect(abstreichMeldung([{ id: '1', betragCent: 150 }])).toBe('1,50 € abgestrichen');
  });
  it('counts a series', () => {
    const s = [150, 150, 150].map((betragCent, i) => ({ id: String(i), betragCent }));
    expect(abstreichMeldung(s)).toBe('3 × abgestrichen, 4,50 €');
  });
});

describe('tasteGesperrt', () => {
  it('only blocks above the Rest', () => {
    expect(tasteGesperrt(300, 300)).toBe(false);
    expect(tasteGesperrt(301, 300)).toBe(true);
    expect(tasteGesperrt(100, 0)).toBe(true);
    expect(tasteGesperrt(99999, null)).toBe(false);
  });
});
