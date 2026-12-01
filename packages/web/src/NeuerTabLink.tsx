import { Anchor, type AnchorProps } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { istStandalone } from './standalone';
import { useTabDrawer } from './TabDrawer';

/**
 * Internal link that opens in a new tab. In the standalone home screen app a tab would reload the app in a
 * separate window, so the target opens in the `TabDrawer` instead. Never use a raw `target="_blank"` with `Link`.
 */
export function NeuerTabLink({
  to,
  children,
  ...rest
}: Readonly<AnchorProps & { to: string; children: ReactNode }>) {
  const drawer = useTabDrawer();
  const standalone = istStandalone() && drawer !== null;
  return (
    <Anchor
      component={Link}
      to={to}
      {...(standalone ? {} : { target: '_blank', rel: 'noopener' })}
      onClick={(e: React.MouseEvent) => {
        if (!standalone || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        drawer.oeffnen(to);
      }}
      {...rest}
    >
      {children}
    </Anchor>
  );
}
