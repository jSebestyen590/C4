import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Switch,
  Text,
} from '@mantine/core';
import { IconArchive, IconArchiveOff, IconEdit, IconPlus } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { MonitorTypDto } from '@c4/shared';
import { useApi } from '../api';
import { fehlerAnzeigen, pruefen } from '../warenApi';
import { monitorInvalidieren, useMonitorTypen } from './monitorDaten';
import { MonitorTypFormular } from './MonitorTypFormular';

/** Types of resources (flat list); archived types stay on their resources but can't be added to plans. */
export function TypenTab() {
  const api = useApi();
  const qc = useQueryClient();
  const { data: typen = [], isLoading, error } = useMonitorTypen({ eigeneFehlermeldung: true });
  const [archiv, setArchiv] = useState(false);
  const [formular, setFormular] = useState<{ typ?: MonitorTypDto } | null>(null);

  const sichtbar = useMemo(
    () =>
      typen
        .filter((t) => archiv || !t.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })),
    [typen, archiv],
  );

  const archivieren = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (t: MonitorTypDto) =>
      pruefen(
        await api.monitor.typen[':id'].$patch({
          param: { id: t.id },
          json: { archiviert: !t.archiviert },
        }),
      ),
    onSuccess: () => monitorInvalidieren(qc),
    onError: (e) => fehlerAnzeigen(e),
  });

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap">
        <Switch
          label="Archivierte anzeigen"
          checked={archiv}
          onChange={(e) => setArchiv(e.currentTarget.checked)}
        />
        <Button leftSection={<IconPlus size={18} />} onClick={() => setFormular({})}>
          Typ anlegen
        </Button>
      </Group>
      {isLoading && <Loader />}
      {error && <Alert color="red">Die Typen konnten nicht geladen werden.</Alert>}
      {!isLoading && !error && sichtbar.length === 0 && (
        <Text c="dimmed">Noch keine Typen angelegt.</Text>
      )}
      {sichtbar.map((t) => (
        <Paper key={t.id} withBorder p="sm">
          <Group justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="wrap" style={{ minWidth: 0 }}>
              <Text fw={500}>{t.name}</Text>
              {t.archiviert && <Badge color="gray">Archiviert</Badge>}
            </Group>
            <Group gap="xs" wrap="nowrap">
              <ActionIcon
                variant="default"
                size="input-md"
                aria-label={`${t.name} umbenennen`}
                onClick={() => setFormular({ typ: t })}
              >
                <IconEdit size={18} />
              </ActionIcon>
              <ActionIcon
                variant="default"
                size="input-md"
                aria-label={t.archiviert ? `${t.name} wiederherstellen` : `${t.name} archivieren`}
                loading={archivieren.isPending && archivieren.variables?.id === t.id}
                onClick={() => archivieren.mutate(t)}
              >
                {t.archiviert ? <IconArchiveOff size={18} /> : <IconArchive size={18} />}
              </ActionIcon>
            </Group>
          </Group>
        </Paper>
      ))}
      {formular && <MonitorTypFormular typ={formular.typ} onClose={() => setFormular(null)} />}
    </Stack>
  );
}
