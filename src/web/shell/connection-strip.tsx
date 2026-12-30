import { notifyManager, onlineManager, useQueryClient, type Query } from '@tanstack/react-query';
import { CloudOff, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isRefusal } from '../lib/api';
import { useOnline } from '../lib/hooks';
import { Button } from '../ui/button';

const RETRY_MS = 10_000;

/** The page still shows what it had, but the last refresh of it got no answer. */
const failedToRefresh = ({ state }: Query): boolean => state.status === 'error' && state.data !== undefined && !isRefusal(state.error);

/** Says that a page may be out of date, instead of replacing the page. Goes away as soon as the workspace answers again. */
export function ConnectionStrip() {
  const client = useQueryClient();
  const cache = client.getQueryCache();
  const online = useOnline();
  const failed = useSyncExternalStore(
    useCallback((notify) => cache.subscribe(notifyManager.batchCalls(notify)), [cache]),
    () => cache.findAll({ type: 'active', predicate: failedToRefresh }).length > 0,
  );
  const [trying, setTrying] = useState(false);

  useEffect(() => {
    if (!online || !failed) return;
    const timer = setInterval(() => void client.refetchQueries({ type: 'active', predicate: failedToRefresh }, { cancelRefetch: false }), RETRY_MS);
    return () => clearInterval(timer);
  }, [client, online, failed]);

  const tryAgain = async () => {
    const start = Date.now();
    setTrying(true);
    await client.refetchQueries({ type: 'active' }, { cancelRefetch: false });
    setTrying(false);
    // A browser can be wrong about being offline. An answer settles it.
    if (cache.findAll({ type: 'active' }).some((query) => query.state.dataUpdatedAt >= start)) onlineManager.setOnline(true);
  };

  const Icon = online ? CloudOff : WifiOff;
  return (
    <div role="status" className="shrink-0 print:hidden">
      {online && !failed ? null : (
        <div className="flex animate-fade-in items-center justify-center gap-x-3 border-b border-amber-line bg-amber-tint px-4 py-1.5 text-sm text-ink max-sm:text-xs">
          <Icon size={15} strokeWidth={1.8} aria-hidden className="shrink-0 text-amber" />
          <p><span className="max-sm:block">{online ? 'The workspace could not be reached.' : 'You are offline.'}</span> What you see may be out of date.</p>
          <Button size="sm" loading={trying} onClick={() => void tryAgain()}>Try again</Button>
        </div>
      )}
    </div>
  );
}
