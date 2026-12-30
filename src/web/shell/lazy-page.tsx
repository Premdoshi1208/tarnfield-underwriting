import { useEffect, useState, type ComponentType } from 'react';
import { UNREACHABLE } from '../lib/api';
import { useOnline } from '../lib/hooks';
import { ErrorState, Spinner } from '../ui/feedback';

/**
 * A page whose code is loaded when it is first opened. When that fails, the person can try again,
 * and a page that was opened without a network appears by itself once there is one.
 */
export function lazyPage(load: () => Promise<ComponentType>): ComponentType {
  let loaded: ComponentType | null = null;
  return function LazyPage() {
    const online = useOnline();
    const [Page, setPage] = useState(() => loaded);
    const [attempt, setAttempt] = useState(1);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      if (loaded) return setPage(() => loaded);
      let wanted = true;
      setFailed(false);
      load().then(
        (page) => { loaded = page; if (wanted) setPage(() => page); },
        () => { if (wanted) setFailed(true); },
      );
      return () => { wanted = false; };
    }, [attempt, online]);

    if (Page) return <Page />;
    if (!failed) return <div className="flex h-64 items-center justify-center"><Spinner size={20} /></div>;
    // Code that is still missing although there is a network was replaced by a newer release. Only a reload finds that.
    const again = () => (online && attempt > 1 ? window.location.reload() : setAttempt(attempt + 1));
    return <ErrorState className="py-24" title="This page could not be loaded" message={UNREACHABLE} onRetry={again} />;
  };
}
