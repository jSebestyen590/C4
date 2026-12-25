import { Button, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';

/** Unknown address inside the app. */
export function NichtGefundenPage() {
  return (
    <Stack p="md" gap="md" maw={480} mx="auto" mt="xl">
      <Title order={2}>Diese Seite gibt es nicht</Title>
      <Text>Vielleicht ist der Link veraltet oder die Adresse hat einen Tippfehler.</Text>
      <Button component={Link} to="/kalender" style={{ alignSelf: 'flex-start' }}>
        Zum Kalender
      </Button>
    </Stack>
  );
}
