import { Alert, Button, Checkbox, Stack, Text } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { THEMA_ABSCHNITT_LABELS, type ThemaKurz } from '@c4/shared';
import { BestaetigenDialog } from '../BestaetigenDialog';

/**
 * Note above the editor of a draft: open Themen that have no "Eingereichtes Thema" block yet. "Themen
 * übernehmen" opens a dialog with all of them ticked and adds the chosen ones at the end of their section.
 */
export function ThemenNachziehen({
  fehlend,
  onUebernehmen,
}: Readonly<{
  fehlend: readonly ThemaKurz[];
  onUebernehmen: (gewaehlt: ThemaKurz[]) => void;
}>) {
  const [offen, setOffen] = useState(false);
  if (fehlend.length === 0) return null;
  return (
    <>
      <Alert
        color="blue"
        icon={<IconInfoCircle />}
        title={
          fehlend.length === 1
            ? '1 offenes Thema fehlt im Protokoll'
            : `${fehlend.length} offene Themen fehlen im Protokoll`
        }
        data-druck="aus"
        data-testid="themen-nachziehen"
      >
        <Stack gap="xs" align="flex-start">
          <Text size="sm">Seit dem Anlegen des Protokolls wurden Themen eingereicht.</Text>
          <Button size="md" onClick={() => setOffen(true)}>
            Themen übernehmen
          </Button>
        </Stack>
      </Alert>
      {offen && (
        <Auswahl fehlend={fehlend} onClose={() => setOffen(false)} onUebernehmen={onUebernehmen} />
      )}
    </>
  );
}

function Auswahl({
  fehlend,
  onClose,
  onUebernehmen,
}: Readonly<{
  fehlend: readonly ThemaKurz[];
  onClose: () => void;
  onUebernehmen: (gewaehlt: ThemaKurz[]) => void;
}>) {
  const [ids, setIds] = useState<string[]>(() => fehlend.map((t) => t.id));
  return (
    <BestaetigenDialog
      titel="Themen übernehmen"
      bestaetigenText="Übernehmen"
      color="blue"
      gesperrt={ids.length === 0}
      onClose={onClose}
      onBestaetigt={() => {
        onUebernehmen(fehlend.filter((t) => ids.includes(t.id)));
        return Promise.resolve();
      }}
    >
      <Checkbox.Group value={ids} onChange={setIds}>
        <Stack gap="sm">
          {fehlend.map((t) => (
            <Checkbox
              key={t.id}
              size="md"
              value={t.id}
              label={`${t.titel} (${THEMA_ABSCHNITT_LABELS[t.abschnitt]})`}
            />
          ))}
        </Stack>
      </Checkbox.Group>
    </BestaetigenDialog>
  );
}
