import { Button, Group, Modal, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import './zuschnitt.css';
import type { RelRechteck } from './scanLogik';

const GANZ: PercentCrop = { unit: '%', x: 0, y: 0, width: 100, height: 100 };

const alsCrop = (r: RelRechteck | null): PercentCrop =>
  r
    ? { unit: '%', x: r.x * 100, y: r.y * 100, width: r.breite * 100, height: r.hoehe * 100 }
    : GANZ;

/**
 * Free crop rectangle (width and height independent, drag corners/edges) on the unedited base
 * image of a section. `null` means the whole image.
 */
export function ZuschnittDialog({
  basisUrl,
  start,
  onUebernehmen,
  onAbbrechen,
}: Readonly<{
  basisUrl: string;
  start: RelRechteck | null;
  onUebernehmen: (zuschnitt: RelRechteck | null) => void;
  onAbbrechen: () => void;
}>) {
  const [crop, setCrop] = useState<PercentCrop>(alsCrop(start));
  const [laeuft, setLaeuft] = useState(false);
  const flaeche = useRef<HTMLDivElement>(null);
  const [hoehe, setHoehe] = useState(0);

  // The image area gets a pixel max height (percent heights do not resolve for the crop wrapper).
  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const beobachter = new ResizeObserver(() => setHoehe(Math.max(0, el.clientHeight - 48)));
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, []);

  const ganz = crop.width >= 99.5 && crop.height >= 99.5 && crop.x <= 0.5 && crop.y <= 0.5;
  const uebernehmen = () => {
    setLaeuft(true);
    onUebernehmen(
      ganz
        ? null
        : {
            x: crop.x / 100,
            y: crop.y / 100,
            breite: crop.width / 100,
            hoehe: crop.height / 100,
          },
    );
  };

  return (
    <Modal
      opened
      onClose={onAbbrechen}
      fullScreen
      zIndex={450}
      title="Abschnitt zuschneiden"
      styles={{
        content: { height: '100dvh', display: 'flex', flexDirection: 'column' },
        body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 0 },
      }}
    >
      <Text size="sm" px="sm" pb="xs">
        Schneide nur den Rand außerhalb des Bons weg. Zieh an den Ecken oder den Rändern des
        Rahmens, nach dem Zuschneiden bestätigst du beim Übernehmen, dass der Bon vollständig und
        lesbar ist.
      </Text>
      <div ref={flaeche} style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <div
          style={{
            position: 'absolute',
            inset: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ReactCrop
            crop={crop}
            onChange={(_, prozent) => setCrop(prozent)}
            minWidth={40}
            minHeight={40}
            keepSelection
            ruleOfThirds
            style={{ maxHeight: hoehe || undefined }}
          >
            <img src={basisUrl} alt="Abschnitt" style={{ objectFit: 'contain' }} />
          </ReactCrop>
        </div>
      </div>
      <Group
        grow
        p="sm"
        style={{ paddingBottom: 'calc(var(--mantine-spacing-sm) + env(safe-area-inset-bottom))' }}
      >
        <Button size="md" variant="default" onClick={onAbbrechen} disabled={laeuft}>
          Abbrechen
        </Button>
        <Button size="md" variant="light" onClick={() => setCrop(GANZ)} disabled={laeuft}>
          Zurücksetzen
        </Button>
        <Button size="md" onClick={uebernehmen} loading={laeuft}>
          Übernehmen
        </Button>
      </Group>
    </Modal>
  );
}
