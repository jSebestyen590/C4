import { Alert, Button, CopyButton, Group, Modal, Stack, Text, TextInput } from '@mantine/core';

/** Kiosk link of a monitor (the page lives under the app's `/app` base path). */
export const monitorAnzeigeLink = (token: string) =>
  `${window.location.origin}/app/monitor/anzeige/${token}`;

/** Shows the kiosk link once, with a copy button; the token can't be read again afterwards. */
export function MonitorLinkDialog({
  name,
  token,
  onClose,
}: Readonly<{ name: string; token: string; onClose: () => void }>) {
  const link = monitorAnzeigeLink(token);
  return (
    <Modal opened onClose={onClose} title={`Link für ${name}`}>
      <Stack>
        <Alert color="yellow" title="Nur jetzt sichtbar">
          Kopiere den Link jetzt und öffne ihn auf dem Monitor. Später kannst du ihn nicht mehr
          anzeigen, nur einen neuen erzeugen.
        </Alert>
        <TextInput label="Link" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
        <Group grow preventGrowOverflow={false}>
          <CopyButton value={link}>
            {({ copied, copy }) => (
              <Button color={copied ? 'teal' : undefined} onClick={copy}>
                {copied ? 'Kopiert' : 'Link kopieren'}
              </Button>
            )}
          </CopyButton>
          <Button variant="default" onClick={onClose}>
            Schließen
          </Button>
        </Group>
        <Text size="xs" c="dimmed">
          Wer den Link kennt, sieht die Anzeige ohne Anmeldung.
        </Text>
      </Stack>
    </Modal>
  );
}
