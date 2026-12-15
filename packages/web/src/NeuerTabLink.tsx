import { Anchor, type AnchorProps } from '@mantine/core';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTabDrawer } from './TabDrawer';

/**
 * Internal link that opens the target in the `TabDrawer` (side view) so the current page stays. A plain left click
 * opens the drawer; middle click, Cmd/Ctrl/Shift click keep the browser default (new tab) via the real `href`.
 * Without a provider it is a normal link. Never use a raw `target="_blank"` with `Link`.
 * `touch` makes the link a standalone 42px touch target (for links on their own line, not inside running text).
 */
export function NeuerTabLink({
  to,
  children,
  touch,
  ...rest
}: Readonly<AnchorProps & { to: string; children: ReactNode; touch?: boolean }>) {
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
      {...(touch ? { mih: 42, style: { display: 'inline-flex', alignItems: 'center' } } : {})}
      {...rest}
    >
      {children}
    </Anchor>
  );
}
