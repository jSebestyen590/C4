import { Route } from 'react-router-dom';
import { ThemaDetailPage } from '../pages/ThemaDetailPage';
import { ThemaBearbeitenPage, ThemaNeuPage } from '../pages/ThemaFormularPages';
import { ThemenPage } from '../pages/ThemenPage';
import { Protected, RequireUsername } from './Geschuetzt';

export function themenRouten() {
  const seite = (element: React.ReactNode) => (
    <Protected permission="profil:bearbeiten">
      <RequireUsername>{element}</RequireUsername>
    </Protected>
  );
  return (
    <>
      <Route path="/themen" element={seite(<ThemenPage />)} />
      <Route path="/themen/neu" element={seite(<ThemaNeuPage />)} />
      <Route path="/themen/:id" element={seite(<ThemaDetailPage />)} />
      <Route path="/themen/:id/bearbeiten" element={seite(<ThemaBearbeitenPage />)} />
    </>
  );
}
