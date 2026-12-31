import { Badge, Box, Button, Collapse, Group } from '@mantine/core';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { useBreit } from './useBreit';

/**
 * Filters of a list: below `sm` behind a "Filter" button (badge: number of active filters) and a
 * collapse, from `sm` on the children are shown directly. `neben` is always visible: below `sm` in one
 * row with the button, from `sm` on before the children.
 */
export function FilterBereich({
  aktiv,
  neben,
  children,
}: Readonly<{ aktiv: number; neben?: ReactNode; children: ReactNode }>) {
  const breit = useBreit();
  const [offen, setOffen] = useState(false);
  if (breit)
    return (
      <>
        {neben}
        {children}
      </>
    );
  const knopf = (
    <Button
      variant="default"
      size="md"
      leftSection={<IconAdjustmentsHorizontal size={18} />}
      rightSection={
        aktiv > 0 ? (
          <Badge circle aria-label={`${aktiv} aktiv`}>
            {aktiv}
          </Badge>
        ) : undefined
      }
      onClick={() => setOffen((o) => !o)}
      aria-expanded={offen}
    >
      Filter
    </Button>
  );
  return (
    <>
      {neben ? (
        <Group align="flex-end" wrap="nowrap" gap="sm">
          <Box style={{ flex: 1, minWidth: 0 }}>{neben}</Box>
          {knopf}
        </Group>
      ) : (
        knopf
      )}
      <Collapse expanded={offen}>{children}</Collapse>
    </>
  );
}
