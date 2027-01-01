import { Box } from '@mantine/core';
import { IconChevronDown } from '@tabler/icons-react';
import type { KeyboardEvent, MouseEvent } from 'react';

/**
 * Own toggle in the right section of a `NavLink` with children whose label navigates: only this opens and
 * closes it. The `NavLink` needs `disableRightSectionRotation`.
 */
export function NavChevron({
  label,
  offen,
  onToggle,
}: Readonly<{ label: string; offen: boolean; onToggle: () => void }>) {
  return (
    <Box
      component="span"
      role="button"
      tabIndex={0}
      aria-label={`${label} ${offen ? 'zuklappen' : 'aufklappen'}`}
      aria-expanded={offen}
      onClick={(e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 42,
        height: 42,
        margin: '-12px -12px -12px 0',
      }}
    >
      <IconChevronDown
        size={18}
        style={{
          transform: offen ? 'rotate(180deg)' : undefined,
          transition: 'transform 150ms ease',
        }}
      />
    </Box>
  );
}
