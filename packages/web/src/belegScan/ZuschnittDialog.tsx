import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';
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
      styles={{ content: { height: '100dvh' } }}
    >
      <Stack gap="sm">
        <Alert color="blue" py="xs">
          Schneide nur den Rand außerhalb des Bons weg. Ziehe an den Ecken oder Kanten.
        </Alert>
        <ReactCrop
          crop={crop}
          onChange={(_, prozent) => setCrop(prozent)}
          minWidth={40}
          minHeight={40}
          keepSelection
          ruleOfThirds
        >
          <img src={basisUrl} alt="Abschnitt" style={{ width: '100%', display: 'block' }} />
        </ReactCrop>
        <Text size="xs" c="dimmed">
          Nach dem Zuschneiden bestätigst du beim Übernehmen, dass der Bon vollständig und lesbar
          ist.
        </Text>
        <Group grow>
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
      </Stack>
    </Modal>
  );
}
