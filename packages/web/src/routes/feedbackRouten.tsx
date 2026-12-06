import { Route } from 'react-router-dom';
import { FeedbackFormularPage } from '../pages/FeedbackFormularPage';
import { FeedbackListePage } from '../pages/FeedbackListePage';
import { FeedbackPage } from '../pages/FeedbackPage';
import { RequireUsername } from './Geschuetzt';

/** Feedback is open to every member with a username; only closing needs `feedback:verwalten` (checked by the API). */
export function feedbackRouten() {
  return (
    <>
      <Route
        path="/feedback"
        element={
          <RequireUsername>
            <FeedbackListePage />
          </RequireUsername>
        }
      />
      <Route
        path="/feedback/neu"
        element={
          <RequireUsername>
            <FeedbackFormularPage />
          </RequireUsername>
        }
      />
      <Route
        path="/feedback/:id"
        element={
          <RequireUsername>
            <FeedbackPage />
          </RequireUsername>
        }
      />
      <Route
        path="/feedback/:id/bearbeiten"
        element={
          <RequireUsername>
            <FeedbackFormularPage />
          </RequireUsername>
        }
      />
    </>
  );
}
