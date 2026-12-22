import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { useApi } from './api';
import { useAuth } from './auth';
import { mitgliederKeys } from './queryKeys';

/** Storage helpers of the one-time questions after sign-in (`PasskeyAbfrage`, `PushAbfrage`). */
export const lesen = (storage: () => Storage, key: string): boolean => {
  try {
    return storage().getItem(key) === '1';
  } catch {
    return false;
  }
};
const hoerer = new Set<() => void>();
let entscheidungen = 0;
export const schreiben = (storage: () => Storage, key: string) => {
  try {
    storage().setItem(key, '1');
  } catch {
    // Storage blocked: the dialog may come back, which is acceptable.
  }
  // Wake up components that depend on the decision (`usePasskeyAbfrageOffen`).
  entscheidungen += 1;
  hoerer.forEach((h) => h());
};
const abonnieren = (h: () => void) => {
  hoerer.add(h);
  return () => void hoerer.delete(h);
};

export const PASSKEY_NEIN_KEY = 'c4.passkey.nein';
export const PASSKEY_SPAETER_KEY = 'c4.passkey.spaeter';

export const kannPasskey = () => typeof window !== 'undefined' && !!window.PublicKeyCredential;

/** Number of own passkeys; `undefined` while loading or when the query failed. */
export function usePasskeyAnzahl(): { anzahl: number | undefined; laedt: boolean } {
  const api = useApi();
  const { user, can } = useAuth();
  const aktiv = !!user && can('profil:bearbeiten');
  const query = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.passkeys,
    enabled: aktiv,
    retry: false,
    queryFn: async () => {
      const res = await api.me.passkeys.$get();
      if (!res.ok) throw new Error('Passkeys konnten nicht geladen werden');
      return (await res.json()).anzahl;
    },
  });
  return { anzahl: query.data, laedt: aktiv && query.isPending };
}

/**
 * Whether the passkey question may still show up (not decided, browser supports it, no passkey yet).
 * `PushAbfrage` waits for it to settle so the two dialogs never compete; `undefined` while it loads.
 */
export function usePasskeyAbfrageOffen(): boolean | undefined {
  const { anzahl, laedt } = usePasskeyAnzahl();
  useSyncExternalStore(abonnieren, () => entscheidungen);
  if (!kannPasskey()) return false;
  if (
    lesen(() => localStorage, PASSKEY_NEIN_KEY) ||
    lesen(() => sessionStorage, PASSKEY_SPAETER_KEY)
  )
    return false;
  if (laedt) return undefined;
  return anzahl === 0;
}
