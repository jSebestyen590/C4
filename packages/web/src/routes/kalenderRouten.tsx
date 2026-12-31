import type { ReactNode } from 'react';
import { Loader } from '@mantine/core';
import { Route, useParams, useSearchParams } from 'react-router-dom';
import { EventDetailPage } from '../pages/EventDetailPage';
import { KontingentPage } from '../pages/KontingentPage';
import { EventFormularPage } from '../pages/EventFormularPage';
import { KalenderEinrichtungPage } from '../pages/KalenderEinrichtungPage';
import { KalenderMeinKalenderPage } from '../pages/KalenderMeinKalenderPage';
import { KalenderPage } from '../pages/KalenderPage';
import { KalenderStatistikPage } from '../pages/KalenderStatistikPage';
import { useKalenderEvent } from '../kalenderDaten';
import { useAuth } from '../auth';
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

/**
 * Editing needs `events:verwalten`; the Termin of a Schulung also those responsible for it (the API
 * decides again).
 */
function EventBearbeitenGeschuetzt({ children }: Readonly<{ children: ReactNode }>) {
  const { id } = useParams();
  const { can } = useAuth();
  const event = useKalenderEvent(can('events:verwalten') ? undefined : id, {
    eigeneFehlermeldung: false,
  });
  if (can('events:verwalten'))
    return <Protected permission="events:verwalten">{children}</Protected>;
  if (event.isPending) return <Loader m="md" />;
  return event.data?.schulung?.darfVerwalten ? (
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
        path="/kalender/events/:id/kontingente/:kontingentId"
        element={
          <Protected permission="kasse:zaehlen">
            <RequireUsername>
              <KontingentPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/kalender/events/:id/bearbeiten"
        element={
          <EventBearbeitenGeschuetzt>
            <RequireUsername>
              <EventFormularPage />
            </RequireUsername>
          </EventBearbeitenGeschuetzt>
        }
      />
    </>
  );
}
