import { Box, Button, Group } from '@mantine/core';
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
 * image of a section, with "Abbrechen", "Zurücksetzen" and "Übernehmen". Shows the whole base with
 * the current crop preset (dimmed outside). `null` means the whole image.
 * `fuellen`: fills the parent (flex column, buttons at the bottom); otherwise the image is at most
 * 70dvh high and the editor sits inline.
 */
export function ZuschnittEditor({
  basisUrl,
  start,
  onUebernehmen,
  onAbbrechen,
  fuellen = false,
}: Readonly<{
  basisUrl: string;
  start: RelRechteck | null;
  onUebernehmen: (zuschnitt: RelRechteck | null) => void;
  onAbbrechen: () => void;
  fuellen?: boolean;
}>) {
  const [crop, setCrop] = useState<PercentCrop>(alsCrop(start));
  const [laeuft, setLaeuft] = useState(false);
  const flaeche = useRef<HTMLDivElement>(null);
  const [hoehe, setHoehe] = useState(0);

  // In fill mode the area gets a pixel max height (percent heights do not resolve for the crop wrapper).
  useEffect(() => {
    const el = flaeche.current;
    if (!fuellen || !el) return;
    const beobachter = new ResizeObserver(() => setHoehe(Math.max(0, el.clientHeight - 48)));
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, [fuellen]);

  const ganz = crop.width >= 99.5 && crop.height >= 99.5 && crop.x <= 0.5 && crop.y <= 0.5;
  const uebernehmen = () => {
    setLaeuft(true);
    onUebernehmen(
      ganz
        ? null
        : { x: crop.x / 100, y: crop.y / 100, breite: crop.width / 100, hoehe: crop.height / 100 },
    );
  };

  const knoepfe = (
    <Group
      grow
      wrap="wrap"
      p={fuellen ? 'sm' : 0}
      pt="sm"
      style={
        fuellen
          ? { paddingBottom: 'calc(var(--mantine-spacing-sm) + env(safe-area-inset-bottom))' }
          : undefined
      }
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
  );

  const cropper = (
    <ReactCrop
      crop={crop}
      onChange={(_, prozent) => setCrop(prozent)}
      minWidth={40}
      minHeight={40}
      keepSelection
      ruleOfThirds
      style={{ maxHeight: fuellen ? hoehe || undefined : '70dvh', touchAction: 'none' }}
    >
      <img src={basisUrl} alt="Abschnitt" style={{ objectFit: 'contain' }} />
    </ReactCrop>
  );

  if (!fuellen) {
    return (
      <Box>
        <Box p={24} style={{ display: 'flex', justifyContent: 'center' }}>
          {cropper}
        </Box>
        {knoepfe}
      </Box>
    );
  }
  return (
    <>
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
          {cropper}
        </div>
      </div>
      {knoepfe}
    </>
  );
}
