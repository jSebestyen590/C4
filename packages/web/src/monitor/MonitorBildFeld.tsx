import { Alert, Button, Group, Image, Loader, Stack, Text } from '@mantine/core';
import { IconPhoto } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { BildZuschnitt } from '../BildZuschnitt';
import type { Ausschnitt } from '../profilbild';
import { BILD_FEHLER, istBilddatei } from '../protokoll/bildLogik';
import { bildZuschneiden } from './bildVerarbeitung';

/**
 * A picture of a resource: either already saved (`key` + `url`) or freshly cut in the browser (`blob`,
 * `url` is an object URL) and uploaded when the form is saved. `format` is the aspect ratio it was cut to.
 */
export interface BildWert {
  key: string | null;
  url: string;
  blob: Blob | null;
  format: number | null;
}

/**
 * Picks a picture, cuts it to `aspect` (width / height; `null` = no cutting) in the cropper, scales it
 * down and hands the result to the parent. With `neuZuschneiden` the current picture no longer fits the
 * wanted format and has to be cut again (from itself: the original is not kept).
 */
export function MonitorBildFeld({
  label,
  wert,
  onChange,
  aspect,
  maxKante,
  neuZuschneiden = false,
  entfernbar = false,
}: Readonly<{
  label: string;
  wert: BildWert | null;
  onChange: (wert: BildWert | null) => void;
  aspect: number | null;
  maxKante: number;
  neuZuschneiden?: boolean;
  entfernbar?: boolean;
}>) {
  const eingabe = useRef<HTMLInputElement>(null);
  const [zuschneiden, setZuschneiden] = useState<File | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  // Object URLs of local pictures are released when replaced or when the form closes.
  const lokaleUrl = wert?.blob ? wert.url : null;
  useEffect(
    () => () => {
      if (lokaleUrl) URL.revokeObjectURL(lokaleUrl);
    },
    [lokaleUrl],
  );

  const uebernehmen = async (datei: Blob, ausschnitt: Ausschnitt | null) => {
    setLaedt(true);
    setFehler(null);
    try {
      const blob = await bildZuschneiden(datei, ausschnitt, maxKante);
      onChange({ key: null, url: URL.createObjectURL(blob), blob, format: aspect });
    } catch (e) {
      setFehler(e instanceof Error ? e.message : BILD_FEHLER.lesen);
    } finally {
      setLaedt(false);
    }
  };

  const gewaehlt = (datei: File | undefined) => {
    if (!datei) return;
    if (!istBilddatei(datei)) return setFehler(BILD_FEHLER.keinBild);
    setFehler(null);
    if (aspect === null) void uebernehmen(datei, null);
    else setZuschneiden(datei);
  };

  /** Cuts the current picture again: a saved one is fetched first. */
  const nochmal = async () => {
    if (!wert) return;
    setFehler(null);
    try {
      // `no-store`: the <img> already loaded this URL without CORS, and S3 only sends the CORS headers when the
      // request has an Origin; reusing that cached response would fail the CORS check.
      const blob = wert.blob ?? (await (await fetch(wert.url, { cache: 'no-store' })).blob());
      setZuschneiden(new File([blob], 'bild.jpg', { type: blob.type || 'image/jpeg' }));
    } catch {
      setFehler('Das aktuelle Bild konnte nicht geladen werden. Wähle das Bild neu aus.');
    }
  };

  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        {label}
      </Text>
      {wert && (
        <Image
          src={wert.url}
          alt={label}
          h={140}
          fit="contain"
          radius="sm"
          bg="dark.9"
          style={{ maxWidth: '100%' }}
        />
      )}
      {neuZuschneiden && wert && (
        <Alert color="orange">
          Das Bildformat hat sich geändert. Schneide das Bild neu zu, bevor du speicherst.
        </Alert>
      )}
      {fehler && <Alert color="red">{fehler}</Alert>}
      <Group gap="xs">
        <Button
          variant="default"
          leftSection={laedt ? <Loader size={16} /> : <IconPhoto size={18} />}
          disabled={laedt}
          onClick={() => eingabe.current?.click()}
        >
          {wert ? 'Anderes Bild wählen' : 'Bild wählen'}
        </Button>
        {wert && aspect !== null && (
          <Button
            variant={neuZuschneiden ? 'filled' : 'default'}
            disabled={laedt}
            onClick={() => void nochmal()}
          >
            Neu zuschneiden
          </Button>
        )}
        {wert && entfernbar && (
          <Button variant="subtle" color="red" onClick={() => onChange(null)}>
            Entfernen
          </Button>
        )}
      </Group>
      <input
        ref={eingabe}
        type="file"
        accept="image/*"
        hidden
        data-testid="monitor-bild-eingabe"
        aria-label={label}
        onChange={(e) => {
          gewaehlt(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      <BildZuschnitt
        datei={zuschneiden}
        aspect={aspect ?? 1}
        onAbbrechen={() => setZuschneiden(null)}
        onUebernehmen={(datei, ausschnitt) => {
          setZuschneiden(null);
          void uebernehmen(datei, ausschnitt);
        }}
      />
    </Stack>
  );
}
