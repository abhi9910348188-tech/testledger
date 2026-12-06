import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui/Feedback';

export default function NotFoundPage({ forbidden }) {
  return (
    <EmptyState
      icon={forbidden ? 'lock' : 'search'}
      title={forbidden ? "You don't have access to this page" : 'Page not found'}
      action={
        <Link className="btn" to="/">
          Back to dashboard
        </Link>
      }
    >
      {forbidden ? 'Your role does not include this feature. Ask an admin if you need access.' : "The page you're looking for doesn't exist."}
    </EmptyState>
  );
}
