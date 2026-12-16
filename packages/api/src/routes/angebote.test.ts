import { describe, expect, it } from 'vitest';
import { bearer, makeApp } from '../test/appTestHelfer';

describe('POST /api/angebote/abruf', () => {
  const abruf = (t: ReturnType<typeof makeApp>, token: string) =>
    t.app.request('/api/angebote/abruf', { method: 'POST', headers: bearer(token) });

  it('starts the fetch and answers 202', async () => {
    const t = makeApp();
    const res = await abruf(t, 'admin-token');
    expect(res.status).toBe(202);
    expect(t.angeboteAbrufStarten).toHaveBeenCalledTimes(1);
  });

  it('answers 409 while a fetch is running', async () => {
    const t = makeApp();
    await t.angebote.abrufStarten('hit');
    const res = await abruf(t, 'admin-token');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('läuft bereits');
    expect(t.angeboteAbrufStarten).not.toHaveBeenCalled();
  });

  it('answers 502 when the start fails', async () => {
    const t = makeApp();
    t.angeboteAbrufStarten.mockRejectedValueOnce(new Error('boom'));
    expect((await abruf(t, 'admin-token')).status).toBe(502);
  });

  it('needs the right angebote:verwalten', async () => {
    const t = makeApp();
    expect((await abruf(t, 'member-token')).status).toBe(403);
    expect(t.angeboteAbrufStarten).not.toHaveBeenCalled();
  });
});
