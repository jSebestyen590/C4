import type { RouteObject } from 'react-router-dom';
import type { AppConfig } from '@c4/shared';
import { App } from '../App';
import { MonitorAnzeigeSeite } from '../monitor/MonitorAnzeigeSeite';
import { FehlerSeite } from '../pages/FehlerSeite';

/**
 * The top-level routes of the data router. The pathless root route catches a crash of the frame itself
 * (and of the monitor page); a crashing page inside the app keeps the menu (`App` renders the error page).
 */
export function routerRouten(config: AppConfig): RouteObject[] {
  return [
    {
      errorElement: <FehlerSeite />,
      children: [
        // Public kiosk page: outside the layout, no login.
        { path: '/monitor/anzeige/:token', element: <MonitorAnzeigeSeite /> },
        {
          path: '*',
          element: <App config={config} />,
          errorElement: (
            <App config={config}>
              <FehlerSeite />
            </App>
          ),
        },
      ],
    },
  ];
}
