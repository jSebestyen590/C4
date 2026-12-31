import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { monitorTypSchema, type MonitorTypDto } from '@c4/shared';
import { useApi } from '../api';
import { fehlerText, pruefen } from '../warenApi';
import { monitorInvalidieren } from './monitorDaten';

/** Creates a type or renames an existing one. */
export function MonitorTypFormular({
  typ,
  onClose,
}: Readonly<{ typ?: MonitorTypDto; onClose: () => void }>) {
  const api = useApi();
  const qc = useQueryClient();
  const [name, setName] = useState(typ?.name ?? '');
  const [fehler, setFehler] = useState<string | null>(null);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: { name: string }) =>
      pruefen(
        typ
          ? await api.monitor.typen[':id'].$patch({ param: { id: typ.id }, json })
          : await api.monitor.typen.$post({ json }),
      ),
    onSuccess: async () => {
      await monitorInvalidieren(qc);
      onClose();
    },
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = monitorTypSchema.safeParse({ name });
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(parsed.data);
  };

  return (
    <Modal opened onClose={onClose} title={typ ? 'Typ umbenennen' : 'Typ anlegen'}>
      <form onSubmit={onSubmit}>
        <Stack>
          <TextInput
            label="Name"
            description="z. B. Veranstaltung, Sponsor, Hinweis"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            error={fehler}
            data-autofocus
          />
          {speichern.error && (
            <Alert color="red">{fehlerText(speichern.error, 'Speichern fehlgeschlagen.')}</Alert>
          )}
          <Group grow preventGrowOverflow={false}>
            <Button variant="default" onClick={onClose}>
              Abbrechen
            </Button>
            <Button type="submit" loading={speichern.isPending}>
              {typ ? 'Speichern' : 'Anlegen'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
