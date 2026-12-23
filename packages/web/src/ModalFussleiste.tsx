import { Stack } from '@mantine/core';
import type { ReactNode } from 'react';

/**
 * Sticky bottom bar inside a `Modal` body: only the content scrolls, the buttons (and an error shown above them)
 * stay reachable. Cancels the body padding so the bar spans the full width; keeps clear of the iOS home indicator.
 */
export function ModalFussleiste({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Stack
      gap="xs"
      p="md"
      pb="calc(var(--mantine-spacing-md) + env(safe-area-inset-bottom))"
      mx="calc(var(--mantine-spacing-md) * -1)"
      mb="calc(var(--mantine-spacing-md) * -1)"
      style={{
        position: 'sticky',
        bottom: 0,
        zIndex: 10,
        background: 'var(--mantine-color-body)',
        borderTop: '1px solid var(--mantine-color-default-border)',
      }}
    >
      {children}
    </Stack>
  );
}
