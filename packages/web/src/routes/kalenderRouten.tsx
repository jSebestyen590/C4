import type { ReactNode } from 'react';
import { Route, useSearchParams } from 'react-router-dom';
import { EventDetailPage } from '../pages/EventDetailPage';
import { EventFormularPage } from '../pages/EventFormularPage';
import { KalenderEinrichtungPage } from '../pages/KalenderEinrichtungPage';
import { KalenderMeinKalenderPage } from '../pages/KalenderMeinKalenderPage';
import { KalenderPage } from '../pages/KalenderPage';
import { KalenderStatistikPage } from '../pages/KalenderStatistikPage';
import { Protected, RequireUsername } from './Geschuetzt';

/**
 * A new event needs `events:verwalten`; a new Schulung Termin (`?schulung=`) only needs to be
 * reachable: whether the caller is responsible for that Schulung is decided by the API.
 */
function NeuesEventGeschuetzt({ children }: Readonly<{ children: ReactNode }>) {
  const [suche] = useSearchParams();
  return suche.get('schulung') ? (
    <Protected permission="kalender:lesen">{children}</Protected>
  ) : (
    <Protected permission="events:verwalten">{children}</Protected>
  );
}

export function kalenderRouten() {
  return (
    <>
      <Route
        path="/kalender"
        element={
          <Protected permission="kalender:lesen">
            <RequireUsername>
              <KalenderPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/statistik"
        element={
          <Protected permission="kalender:lesen">
            <RequireUsername>
              <KalenderStatistikPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/mein-kalender"
        element={
          <Protected permission="kalender:lesen">
            <RequireUsername>
              <KalenderMeinKalenderPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/einrichtung"
        element={
          <Protected permission="kalender:einrichten">
            <RequireUsername>
              <KalenderEinrichtungPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/events/neu"
        element={
          <NeuesEventGeschuetzt>
            <RequireUsername>
              <EventFormularPage />
            </RequireUsername>
          </NeuesEventGeschuetzt>
        }
      />
      <Route
        path="/kalender/events/:id"
        element={
          <Protected permission="kalender:lesen">
            <RequireUsername>
              <EventDetailPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/events/:id/bearbeiten"
        element={
          <Protected permission="events:verwalten">
            <RequireUsername>
              <EventFormularPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
