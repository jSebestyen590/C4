import { Route } from 'react-router-dom';
import type { AppConfig } from '@c4/shared';
import { CallbackPage } from '../pages/CallbackPage';
import { NichtGefundenPage } from '../pages/NichtGefundenPage';
import { angeboteRouten } from './angeboteRouten';
import { anleitungenRouten } from './anleitungenRouten';
import { bilderRouten } from './bilderRouten';
import { buchRouten } from './buchRouten';
import { feedbackRouten } from './feedbackRouten';
import { finanzenRouten } from './finanzenRouten';
import { inventarRouten } from './inventarRouten';
import { kalenderRouten } from './kalenderRouten';
import { Protected } from './Geschuetzt';
import { lagerRouten } from './lagerRouten';
import { mitgliederRouten } from './mitgliederRouten';
import { monitorRouten } from './monitorRouten';
import { persoenlichRouten } from './persoenlichRouten';
import { postenRouten } from './postenRouten';
import { privatpartysRouten } from './privatpartysRouten';
import { protokolleRouten } from './protokolleRouten';
import { schluesselRouten } from './schluesselRouten';
import { schulungenRouten } from './schulungenRouten';
import { themenRouten } from './themenRouten';
import { trichterRouten } from './trichterRouten';
import { umfragenRouten } from './umfragenRouten';

/**
 * Composes the per-feature route modules. `<Routes>` accepts only `<Route>` or fragments as children, so
 * this is a plain function called inline, not a component. Used by the main area and the `TabDrawer`.
 */
export function appRouten(config: AppConfig) {
  return (
    <>
      <Route path="/auth/callback" element={<CallbackPage config={config} />} />
      {persoenlichRouten()}
      {mitgliederRouten()}
      {postenRouten()}
      {finanzenRouten()}
      {buchRouten()}
      {schluesselRouten()}
      {schulungenRouten()}
      {trichterRouten()}
      {bilderRouten()}
      {privatpartysRouten()}
      {feedbackRouten()}
      {protokolleRouten()}
      {anleitungenRouten()}
      {umfragenRouten()}
      {lagerRouten()}
      {angeboteRouten()}
      {inventarRouten()}
      {monitorRouten()}
      {kalenderRouten()}
      {themenRouten()}
      <Route
        path="*"
        element={
          <Protected>
            <NichtGefundenPage />
          </Protected>
        }
      />
    </>
  );
}
