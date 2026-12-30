import { Button } from '../ui/button';
import { LogoMark } from '../ui/logo';
import { Spinner } from '../ui/feedback';

/** Shown for the moment it takes to open the visitor's workspace, or if that fails. */
export function StartScreen({ error, retry }: { error: Error | null; retry: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <LogoMark size={44} />
      {error ? (
        <div role="alert" className="max-w-sm">
          <h1 className="text-lg font-semibold">The workspace did not open</h1>
          <p className="mt-1 text-sm text-muted">{error.message}</p>
          <Button className="mt-4" variant="primary" onClick={retry}>Try again</Button>
        </div>
      ) : <Spinner label="Opening your workspace" />}
    </main>
  );
}
