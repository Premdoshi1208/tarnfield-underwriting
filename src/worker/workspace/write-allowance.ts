/**
 * Shares out the daily database writes.
 *
 * The free plan allows 100,000 written rows a day for all visitors together.
 * Beyond that no workspace can be opened until midnight UTC. So every workspace
 * counts what it writes, and changes are refused once the workspace, the network
 * it is used from or the whole demo has used its share. Reading always works.
 */
import { ApiError } from './errors';
import { attemptWith, dayOf, GLOBAL_SCOPE, type SharedDatabase, type UsageScopes } from './shared-database';

/** A full walkthrough writes a few hundred rows. */
export const WRITE_LIMITS = { workspace: 8_000, network: 30_000, global: 85_000 };
/** The shared ledger is written once for this many rows, not once for every change. Opening a workspace writes about as many. */
const REPORT_EVERY = 40;

const REFUSED: Record<keyof typeof WRITE_LIMITS, string> = {
  workspace: 'This demo workspace has recorded as many changes as it may in one day. You can keep reading, and changes work again after 00:00 UTC.',
  network: 'Your network has recorded as many changes in this demo as it may in one day. You can keep reading, and changes work again after 00:00 UTC.',
  global: "Today's free allowance for recording changes is used up for all visitors. You can keep reading, and changes work again after 00:00 UTC.",
};

type Usage = Record<keyof typeof WRITE_LIMITS, number>;
const NOTHING: Usage = { workspace: 0, network: 0, global: 0 };

export class WriteAllowance {
  /** What the ledger said last, and for which day and network. */
  private known: { scope: string; usage: Usage } | null = null;
  private unreported = 0;

  constructor(private readonly database: SharedDatabase, private readonly scopes: UsageScopes, private readonly now: () => Date, private readonly limits: Usage = WRITE_LIMITS) {}

  /** Called for every statement that writes. */
  count(rows: number): void {
    this.unreported += rows;
  }

  /** Throws when nothing more may be written today. */
  async assertLeft(): Promise<void> {
    const usage = this.known?.scope === this.currentScope() ? this.known.usage : await this.load();
    for (const scope of ['workspace', 'network', 'global'] as const) {
      if (usage[scope] + this.unreported >= this.limits[scope]) throw new ApiError('rate_limited', REFUSED[scope]);
    }
  }

  /** Adds what was written since the last time to the ledger. */
  async report(): Promise<void> {
    if (this.unreported < REPORT_EVERY) return;
    const rows = this.unreported;
    this.unreported = 0;
    const scopes = [GLOBAL_SCOPE, this.scopes.workspace, this.scopes.network()].filter((scope) => scope !== null);
    await this.attempt('report', async () => {
      await this.database
        .prepare(`INSERT INTO write_usage (day, scope, rows) VALUES ${scopes.map(() => '(?, ?, ?)').join(', ')} ON CONFLICT (day, scope) DO UPDATE SET rows = rows + excluded.rows`)
        .bind(...scopes.flatMap((scope) => [dayOf(this.now()), scope, rows]))
        .run();
    }, undefined);
    await this.load();
  }

  private readonly attempt = attemptWith('write_allowance_failed');
  private currentScope = () => `${dayOf(this.now())} ${this.scopes.network()}`;

  private async load(): Promise<Usage> {
    const scope = this.currentScope();
    const usage = await this.attempt('load', async (): Promise<Usage> => {
      const { results } = await this.database
        .prepare('SELECT scope, rows FROM write_usage WHERE day = ? AND scope IN (?, ?, ?)')
        .bind(dayOf(this.now()), GLOBAL_SCOPE, this.scopes.workspace, this.scopes.network())
        .all<{ scope: string; rows: number }>();
      const of = (name: string | null) => results.find((row) => row.scope === name)?.rows ?? 0;
      return { workspace: of(this.scopes.workspace), network: of(this.scopes.network()), global: of(GLOBAL_SCOPE) };
    }, NOTHING);
    this.known = { scope, usage };
    return usage;
  }
}
