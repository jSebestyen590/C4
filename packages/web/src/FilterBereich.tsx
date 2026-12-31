import { Badge, Button, Collapse } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';

/**
 * Filters of a list: below `sm` behind a "Filter" button (badge: number of active filters) and a
 * collapse, from `sm` on the children are shown directly.
 */
export function FilterBereich({
  aktiv,
  children,
}: Readonly<{ aktiv: number; children: ReactNode }>) {
  const breit = useMediaQuery('(min-width: 48em)') ?? false;
  const [offen, setOffen] = useState(false);
  if (breit) return <>{children}</>;
  return (
    <>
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
      <Collapse expanded={offen}>{children}</Collapse>
    </>
  );
}
