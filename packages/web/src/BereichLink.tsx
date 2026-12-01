import type { AnchorProps } from '@mantine/core';
import { IconLayoutSidebarRight } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { NeuerTabLink } from './NeuerTabLink';

/**
 * Link from a Finanzen page into another area (Events, Waren, Mitglieder, ...). Opens in the side drawer so
 * the Finanzer:in keeps the work page (middle click: new tab). Links inside /finanzen use a plain `Anchor`/`Link`.
 */
export function BereichLink({
  to,
  children,
  ...rest
}: Readonly<AnchorProps & { to: string; children: ReactNode }>) {
  return (
    <NeuerTabLink to={to} {...rest}>
      {children}
      <IconLayoutSidebarRight
        size={14}
        aria-label="öffnet seitlich"
        style={{ marginLeft: 3, verticalAlign: '-2px', flexShrink: 0 }}
      >
        <title>öffnet seitlich</title>
      </IconLayoutSidebarRight>
    </NeuerTabLink>
  );
}
