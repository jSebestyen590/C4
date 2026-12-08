import { Modal, Text } from '@mantine/core';
import type { RelRechteck } from './scanLogik';
import { ZuschnittEditor } from './ZuschnittEditor';

/** Full-screen dialog around the `ZuschnittEditor` (used from the camera view). */
export function ZuschnittDialog({
  basisUrl,
  start,
  onUebernehmen,
  onAbbrechen,
  hinweis = 'Schneide nur den Rand außerhalb des Bons weg. Zieh an den Ecken oder den Rändern des Rahmens, nach dem Zuschneiden bestätigst du beim Übernehmen, dass der Bon vollständig und lesbar ist.',
}: Readonly<{
  basisUrl: string;
  start: RelRechteck | null;
  onUebernehmen: (zuschnitt: RelRechteck | null) => void;
  onAbbrechen: () => void;
  /** Text above the editor. */
  hinweis?: string;
}>) {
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
        {hinweis}
      </Text>
      <ZuschnittEditor
        fuellen
        basisUrl={basisUrl}
        start={start}
        onUebernehmen={onUebernehmen}
        onAbbrechen={onAbbrechen}
      />
    </Modal>
  );
}
