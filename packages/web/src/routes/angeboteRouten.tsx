import { Route } from 'react-router-dom';
import { AngebotMerklisteDetailPage } from '../pages/AngebotMerklisteDetailPage';
import { AngebotMerklistePage } from '../pages/AngebotMerklistePage';
import { AngebotePage } from '../pages/AngebotePage';
import { Protected, RequireUsername } from './Geschuetzt';

export function angeboteRouten() {
  return (
    <>
      <Route
        path="/angebote"
        element={
          <Protected permission="angebote:lesen">
            <RequireUsername>
              <AngebotePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/angebote/merkliste"
        element={
          <Protected permission="angebote:verwalten">
            <RequireUsername>
              <AngebotMerklistePage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/angebote/merkliste/:wareId"
        element={
          <Protected permission="angebote:verwalten">
            <RequireUsername>
              <AngebotMerklisteDetailPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
