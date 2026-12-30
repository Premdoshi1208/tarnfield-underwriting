import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { BootstrapResponse } from '../../shared/api';
import type { Person } from '../../shared/domain';
import { can as roleCan, type Permission } from '../../shared/workflow';
import { setActingPersona } from './api';
import { useBootstrap } from './queries';

interface Session { data: BootstrapResponse; persona: Person; can: (permission: Permission) => boolean }

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ fallback, children }: { fallback: (state: { error: Error | null; retry: () => void }) => ReactNode; children: ReactNode }) {
  const { data, error, refetch } = useBootstrap();
  // Set during render so the very first child query already carries the identity.
  if (data) setActingPersona(data.persona.id);
  useEffect(() => { if (data) setActingPersona(data.persona.id); }, [data]);
  const value = useMemo(() => (data ? { data, persona: data.persona, can: (p: Permission) => roleCan(data.persona.role, p) } : null), [data]);
  if (!value) return <>{fallback({ error, retry: () => void refetch() })}</>;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
