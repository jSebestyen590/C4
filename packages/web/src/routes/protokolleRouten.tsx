import { Route } from 'react-router-dom';
import { ProtokollArchivPage } from '../pages/ProtokollArchivPage';
import { ProtokollNeuPage } from '../pages/ProtokollNeuPage';
import { ProtokollPage } from '../pages/ProtokollPage';
import { BeschluessePage } from '../pages/BeschluessePage';
import { ProtokollePage } from '../pages/ProtokollePage';
import { WahlenPage } from '../pages/WahlenPage';
import { ProtokollSuchePage } from '../pages/ProtokollSuchePage';
import { Protected, RequireUsername } from './Geschuetzt';

export function protokolleRouten() {
  return (
    <>
      <Route
        path="/protokolle"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <ProtokollePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/beschluesse"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <BeschluessePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/wahlen"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <WahlenPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/protokolle/neu"
        element={
          <Protected permission="protokolle:schreiben">
            <RequireUsername>
              <ProtokollNeuPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/protokolle/suche"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <ProtokollSuchePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/protokolle/archiv/:id"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <ProtokollArchivPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/protokolle/:id"
        element={
          <Protected permission="protokolle:lesen">
            <RequireUsername>
              <ProtokollPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
