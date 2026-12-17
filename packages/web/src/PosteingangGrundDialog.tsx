import { Button, Group, Text, Textarea } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { BestaetigenDialog } from './BestaetigenDialog';
import { GRUND_MAX, grundGueltig, VERWERF_SCHNELLWAHL } from './posteingangLogik';

/**
 * Asks for a required reason before a Posteingang entry is discarded or reopened. With `schnellwahl` the common reasons
 * are buttons that fill the free text field (the text stays editable).
 */
export function PosteingangGrundDialog({
  titel,
  bestaetigenText,
  hinweis,
  schnellwahl = false,
  onClose,
  onBestaetigt,
}: Readonly<{
  titel: string;
  bestaetigenText: string;
  hinweis: ReactNode;
  schnellwahl?: boolean;
  onClose: () => void;
  onBestaetigt: (grund: string) => Promise<void>;
}>) {
  const [grund, setGrund] = useState('');
  return (
    <BestaetigenDialog
      titel={titel}
      bestaetigenText={bestaetigenText}
      color={schnellwahl ? 'red' : 'blue'}
      gesperrt={!grundGueltig(grund)}
      onClose={onClose}
      onBestaetigt={() => onBestaetigt(grund.trim())}
    >
      <Text size="sm">{hinweis}</Text>
      {schnellwahl && (
        <Group gap="xs" role="group" aria-label="Schnellwahl für den Grund">
          {VERWERF_SCHNELLWAHL.map((g) => (
            <Button
              key={g}
              size="md"
              variant={grund === g ? 'filled' : 'default'}
              onClick={() => setGrund(g)}
            >
              {g}
            </Button>
          ))}
        </Group>
      )}
      <Textarea
        label="Begründung"
        description="Pflicht, sie bleibt im Verlauf des Eingangs stehen."
        autosize
        minRows={2}
        maxLength={GRUND_MAX}
        value={grund}
        onChange={(e) => setGrund(e.currentTarget.value)}
        data-autofocus
      />
    </BestaetigenDialog>
  );
}
