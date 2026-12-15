import { Container } from '@mantine/core';
import { Routes } from 'react-router-dom';
import type { AppConfig } from '@c4/shared';
import { AppLayout } from './AppLayout';
import { PasskeyAbfrage } from './PasskeyAbfrage';
import { PushAbfrage } from './PushAbfrage';
import { appRouten } from './routes/appRouten';
import { TabDrawerProvider } from './TabDrawer';

/** Main area: the route modules (`routes/appRouten.tsx`) inside the layout; `TabDrawer` reuses them. */
export function App({ config }: Readonly<{ config: AppConfig }>) {
  return (
    <TabDrawerProvider config={config}>
      <AppLayout>
        {/* Full width: the member list uses all space; other pages limit their own content width. */}
        <Container fluid p={0}>
          <Routes>{appRouten(config)}</Routes>
        </Container>
        <PasskeyAbfrage />
        <PushAbfrage />
      </AppLayout>
    </TabDrawerProvider>
  );
}
