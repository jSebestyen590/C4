import { Anchor, type AnchorProps } from '@mantine/core';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTabDrawer } from './TabDrawer';

/**
 * Internal link that opens the target in the `TabDrawer` (side view) so the current page stays. A plain left click
 * opens the drawer; middle click, Cmd/Ctrl/Shift click keep the browser default (new tab) via the real `href`.
 * Without a provider it is a normal link. Never use a raw `target="_blank"` with `Link`.
 */
export function NeuerTabLink({
  to,
  children,
  ...rest
}: Readonly<AnchorProps & { to: string; children: ReactNode }>) {
  const drawer = useTabDrawer();
  return (
    <Anchor
      component={Link}
      to={to}
      onClick={(e: MouseEvent) => {
        if (!drawer || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        drawer.oeffnen(to);
      }}
      {...rest}
    >
      {children}
    </Anchor>
  );
}
