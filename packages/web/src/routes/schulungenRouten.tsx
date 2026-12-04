import { Route } from 'react-router-dom';
import { SchulungDetailPage } from '../pages/SchulungDetailPage';
import { SchulungenKettePage } from '../pages/SchulungenKettePage';
import { SchulungenPage } from '../pages/SchulungenPage';
import { SchulungFormularPage } from '../pages/SchulungFormularPage';
import { Protected, RequireUsername } from './Geschuetzt';

export function schulungenRouten() {
  return (
    <>
      <Route
        path="/schulungen"
        element={
          <Protected permission="profil:bearbeiten">
            <RequireUsername>
              <SchulungenPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/schulungen/neu"
        element={
          <Protected permission="schulungen:verwalten">
            <RequireUsername>
              <SchulungFormularPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/schulungen/kette"
        element={
          <Protected permission="schulungen:verwalten">
            <RequireUsername>
              <SchulungenKettePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/schulungen/:id"
        element={
          <Protected permission="profil:bearbeiten">
            <RequireUsername>
              <SchulungDetailPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/schulungen/:id/bearbeiten"
        element={
          <Protected permission="schulungen:verwalten">
            <RequireUsername>
              <SchulungFormularPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
