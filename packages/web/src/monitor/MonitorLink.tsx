import { ActionIcon, CopyButton, Stack, Text, TextInput } from '@mantine/core';
import { IconCheck, IconCopy } from '@tabler/icons-react';
import { monitorAnzeigeLink } from './monitorDaten';

/** The kiosk link of a monitor as a read-only field with a copy button. */
export function MonitorLink({ token }: Readonly<{ token: string }>) {
  const link = monitorAnzeigeLink(token);
  return (
    <Stack gap={4}>
      <TextInput
        label="Link für den Monitor"
        value={link}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
        rightSectionWidth={48}
        rightSection={
          <CopyButton value={link} timeout={1500}>
            {({ copied, copy }) => (
              <ActionIcon
                variant="subtle"
                color={copied ? 'teal' : 'gray'}
                size={42}
                onClick={copy}
                aria-label={copied ? 'Kopiert' : 'Link kopieren'}
              >
                {copied ? <IconCheck size={20} /> : <IconCopy size={20} />}
              </ActionIcon>
            )}
          </CopyButton>
        }
      />
      <Text size="xs" c="dimmed">
        Wer den Link kennt, sieht die Anzeige ohne Anmeldung.
      </Text>
    </Stack>
  );
}
