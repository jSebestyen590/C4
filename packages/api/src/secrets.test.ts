import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const send = vi.hoisted(() => vi.fn());
vi.mock('@aws-sdk/client-secrets-manager', () => ({
  SecretsManagerClient: class {
    send = send;
  },
  GetSecretValueCommand: class {
    constructor(public input: unknown) {}
  },
}));

import { createVapidLeser } from './benachrichtigungen';
import { OneDriveZugangSchema } from './onedrive';
import { createSecretLeser } from './secrets';

const secret = (obj: unknown) => send.mockResolvedValue({ SecretString: JSON.stringify(obj) });

beforeEach(() => {
  send.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('createSecretLeser', () => {
  const schema = z.object({ a: z.string() });

  it('reads one section and ignores the others', async () => {
    secret({ a: { a: 'x' }, b: { b: 1 } });
    const leser = createSecretLeser('arn', 'eu', schema, 'Test', 'a');
    expect(await leser()).toEqual({ a: 'x' });
    expect(await leser()).toEqual({ a: 'x' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('is undefined without ARN, without section or with an invalid section', async () => {
    expect(await createSecretLeser(undefined, 'eu', schema, 'Test', 'a')()).toBeUndefined();
    secret({ b: {} });
    expect(await createSecretLeser('arn', 'eu', schema, 'Test', 'a')()).toBeUndefined();
    secret({ a: { a: 1 } });
    expect(await createSecretLeser('arn', 'eu', schema, 'Test', 'a')()).toBeUndefined();
  });
});

describe('onedrive section', () => {
  it('is missing or incomplete: not set up', async () => {
    secret({ partymail: {} });
    expect(
      await createSecretLeser('arn', 'eu', OneDriveZugangSchema, 'OneDrive', 'onedrive')(),
    ).toBeUndefined();
    secret({ onedrive: { clientId: 'c', clientSecret: 's' } });
    expect(
      await createSecretLeser('arn', 'eu', OneDriveZugangSchema, 'OneDrive', 'onedrive')(),
    ).toBeUndefined();
  });

  it('reads client id, secret and Bilder folder', async () => {
    secret({ onedrive: { clientId: 'c', clientSecret: 's', bilderOrdner: 'Cloud4/Bilder' } });
    expect(
      await createSecretLeser('arn', 'eu', OneDriveZugangSchema, 'OneDrive', 'onedrive')(),
    ).toEqual({ clientId: 'c', clientSecret: 's', bilderOrdner: 'Cloud4/Bilder' });
  });
});

describe('createVapidLeser', () => {
  it('reads the vapid section', async () => {
    secret({ vapid: { publicKey: 'pub', privateKey: 'priv' } });
    expect(await createVapidLeser('arn', 'eu')()).toEqual({ publicKey: 'pub', privateKey: 'priv' });
  });

  it('is off (undefined, no crash) when the section is missing', async () => {
    secret({ sumup: {} });
    expect(await createVapidLeser('arn', 'eu')()).toBeUndefined();
    send.mockRejectedValue(new Error('no version'));
    expect(await createVapidLeser('arn2', 'eu')()).toBeUndefined();
  });

  it('generates a stable in-memory pair without ARN (local development)', async () => {
    const leser = createVapidLeser(undefined, 'eu');
    const a = await leser();
    expect(a?.publicKey).toBeTruthy();
    expect(await leser()).toBe(a);
  });
});
