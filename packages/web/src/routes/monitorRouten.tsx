import { Route } from 'react-router-dom';
import { MonitorPage } from '../monitor/MonitorPage';
import { MonitorPlanPage } from '../monitor/MonitorPlanPage';
import { Protected, RequireUsername } from './Geschuetzt';

export function monitorRouten() {
  return (
    <>
      <Route
        path="/monitor"
        element={
          <Protected permission="monitor:verwalten">
            <RequireUsername>
              <MonitorPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/monitor/plaene/neu"
        element={
          <Protected permission="monitor:verwalten">
            <RequireUsername>
              <MonitorPlanPage />
            </RequireUsername>
          </Protected>
        }
      />
      <Route
        path="/monitor/plaene/:id"
        element={
          <Protected permission="monitor:verwalten">
            <RequireUsername>
              <MonitorPlanPage />
            </RequireUsername>
          </Protected>
        }
      />
    </>
  );
}
