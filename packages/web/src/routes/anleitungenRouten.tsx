import { Route } from 'react-router-dom';
import { AnleitungBearbeitenPage } from '../pages/AnleitungBearbeitenPage';
import { AnleitungenPage } from '../pages/AnleitungenPage';
import { AnleitungNeuPage } from '../pages/AnleitungNeuPage';
import { AnleitungPage } from '../pages/AnleitungPage';
import { Protected, RequireUsername } from './Geschuetzt';

// The reading mode (`/anleitungen/:id/lesen`) is added in a later step.
export function anleitungenRouten() {
  return (
    <>
      <Route
        path="/anleitungen"
        element={
          <Protected permission="anleitungen:lesen">
            <RequireUsername>
              <AnleitungenPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/anleitungen/neu"
        element={
          <Protected permission="anleitungen:schreiben">
            <RequireUsername>
              <AnleitungNeuPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/anleitungen/:id"
        element={
          <Protected permission="anleitungen:lesen">
            <RequireUsername>
              <AnleitungPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/anleitungen/:id/bearbeiten"
        element={
          <Protected permission="anleitungen:schreiben">
            <RequireUsername>
              <AnleitungBearbeitenPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
