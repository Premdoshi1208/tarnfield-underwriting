import { SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { usePageTitle } from '../lib/hooks';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/feedback';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <EmptyState className="py-24" icon={SearchX} title="There is nothing at this address" action={<Button asChild variant="primary"><Link to="/inbox">Open the inbox</Link></Button>}>
      The link may be from another visitor's workspace. Each workspace is private to one browser.
    </EmptyState>
  );
}
