import { Button } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { dateiSichern } from './dateiHerunterladen';

/**
 * Button that saves an archive file (presigned URL) under a readable `name`. The file is fetched in
 * advance, so the click can open the share sheet on phones (see `dateiSichern`). `schluessel` (e.g.
 * the SHA-256) identifies the content, the presigned URL changes on every load. Falls back to opening
 * the URL when the fetch fails.
 */
export function DateiSichernKnopf({
  url,
  name,
  schluessel,
  children,
}: {
  url: string;
  name: string;
  schluessel: string;
  children: ReactNode;
}) {
  const datei = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: ['datei', schluessel],
    queryFn: async () => {
      const antwort = await fetch(url);
      if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
      return antwort.blob();
    },
    staleTime: Infinity,
    retry: false,
  });
  return (
    <Button
      variant="default"
      loading={datei.isPending}
      onClick={() =>
        datei.data ? void dateiSichern(datei.data, name) : window.open(url, '_blank', 'noreferrer')
      }
    >
      {children}
    </Button>
  );
}
