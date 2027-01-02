import { Button, Group, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';

/** Shown by the router when a page (or, as the last resort, the frame itself) crashes while rendering. */
export function FehlerSeite() {
  return (
    <Stack p="md" gap="md" maw={480} mx="auto" mt="xl">
      <Title order={2}>Hier ist etwas schiefgelaufen</Title>
      <Text>
        Lade die Seite neu. Wenn es wieder passiert, melde es bitte über das Feedback-Symbol oben.
      </Text>
      <Group>
        <Button onClick={() => window.location.reload()}>Neu laden</Button>
        <Button component={Link} to="/kalender" variant="default">
          Zum Kalender
        </Button>
      </Group>
    </Stack>
  );
}
