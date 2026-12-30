import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { RechnungDetailDto } from '@c4/shared';
import { useApi } from './api';
import { finanzenKeys, jsonOderFehler } from './finanzenDaten';
import { fehlerText } from './warenApi';

/** Notes that the Rechnung was sent outside the app (post, hand over, own mail). Mount only while open. */
export function RechnungVersandManuellDialog({
  rechnung,
  onClose,
}: Readonly<{ rechnung: RechnungDetailDto; onClose: () => void }>) {
  const api = useApi();
  const qc = useQueryClient();
  const [notiz, setNotiz] = useState('');
  const markieren = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      jsonOderFehler<{ id: string }>(
        await api.finanzen.rechnungen[':id'].versand.manuell.$post({
          param: { id: rechnung.id },
          json: { notiz: notiz.trim() || undefined },
        }),
      ),
    onSuccess: () => {
      notifications.show({ color: 'green', message: 'Als versendet markiert.' });
      void qc.invalidateQueries({ queryKey: finanzenKeys.rechnung(rechnung.id) });
      onClose();
    },
  });

  return (
    <Modal
      opened
      onClose={markieren.isPending ? () => undefined : onClose}
      closeOnEscape={!markieren.isPending}
      closeOnClickOutside={!markieren.isPending}
      withCloseButton={!markieren.isPending}
      title={`Rechnung ${rechnung.nummer} als versendet markieren`}
    >
      <Stack>
        <Text>
          Halte fest, dass du die Rechnung selbst verschickt hast (z. B. per Post oder aus deinem
          Mailprogramm). Es wird nichts gesendet.
        </Text>
        <Textarea
          label="Notiz (optional)"
          description="Zum Beispiel, wann und wie die Rechnung verschickt wurde."
          autosize
          minRows={2}
          maxLength={500}
          value={notiz}
          onChange={(e) => setNotiz(e.currentTarget.value)}
          data-autofocus
        />
        {markieren.isError && (
          <Alert color="red">
            {fehlerText(markieren.error, 'Das Markieren ist fehlgeschlagen.')}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={markieren.isPending}>
            Abbrechen
          </Button>
          <Button loading={markieren.isPending} onClick={() => markieren.mutate()}>
            Als versendet markieren
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
