/** Versions of the appetite guide: the two that ship with the app, then any published in this workspace. */
import type { GuideResponse, PublishGuideRequest } from '../../shared/api';
import type { GuideVersion, Person, SubmissionSummary } from '../../shared/domain';
import { officeDay } from '../../shared/format';
import { GUIDE_VERSIONS } from '../../shared/guide';
import { hashOf } from './canonical';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import { humanActor } from './events';
import { applyRuleEdit } from './guide-edits';
import type { SqlStore } from './sql';

const BUILT_IN: GuideVersion[] = GUIDE_VERSIONS.map((source) => ({ ...source, contentHash: hashOf(source.rules) }));

export class GuideLibrary {
  constructor(private readonly sql: SqlStore, private readonly now: () => Date) {}

  /** Oldest first. */
  versions(): GuideVersion[] {
    return [...BUILT_IN, ...this.published()];
  }

  /** The versions that were published in this workspace. */
  published(): GuideVersion[] {
    const stored = this.sql.query<{ body: string }>('SELECT body FROM guides').map((row) => JSON.parse(row.body) as GuideVersion);
    return stored.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  }

  current(): GuideVersion {
    return this.versions().at(-1)!;
  }

  version(version: string): GuideVersion {
    const found = this.versions().find((guide) => guide.version === version);
    if (!found) throw new ApiError('not_found', `There is no guide version ${version}.`);
    return found;
  }

  publish(person: Person, request: PublishGuideRequest): GuideVersion {
    const base = this.current();
    if (request.baseVersion !== base.version) {
      throw new ApiError('conflict', `Version ${base.version} was published after you started editing. Review it, then make your change again.`);
    }
    const rules = [...base.rules];
    for (const edit of request.edits) {
      const position = rules.findIndex((rule) => rule.id === edit.ruleId);
      const rule = rules[position];
      if (!rule) throw new ApiError('invalid_request', `The guide has no rule ${edit.ruleId}.`, { [edit.ruleId]: 'Unknown rule.' });
      rules[position] = applyRuleEdit(rule, edit);
    }
    const publishedAt = this.now().toISOString();
    const guide: GuideVersion = {
      version: nextVersion(base.version),
      title: base.title,
      effectiveFrom: officeDay(publishedAt),
      publishedAt,
      publishedBy: person.id,
      changeNote: request.changeNote,
      rules,
      contentHash: hashOf(rules),
    };
    this.sql.run('INSERT INTO guides (version, body) VALUES (?, ?)', guide.version, JSON.stringify(guide));
    return guide;
  }

  overview(submissions: SubmissionSummary[]): GuideResponse {
    const versions = this.versions();
    return {
      current: versions.at(-1)!,
      versions: versions.toReversed().map(({ rules, ...guide }) => ({
        ...guide,
        ruleCount: rules.length,
        decisions: submissions.filter((s) => s.decision !== null && s.guideVersion === guide.version).length,
      })),
    };
  }
}

/** Analyses made with an earlier version count as out of date from here on, see `staleness`. */
export function publishGuide(workspace: WorkspaceContext, person: Person, request: PublishGuideRequest): void {
  workspace.sql.transaction(() => {
    const guide = workspace.guides.publish(person, request);
    workspace.events.append({
      type: 'guide.version_published',
      actor: humanActor(person),
      summary: `${person.name} published version ${guide.version} of the appetite guide. ${guide.changeNote}`,
      data: { version: guide.version, replaces: request.baseVersion, rules: request.edits.map((edit) => edit.ruleId), changeNote: guide.changeNote, contentHash: guide.contentHash },
    });
  });
}

/** "2026.2" is followed by "2026.3". */
function nextVersion(version: string): string {
  const [year, edition] = version.split('.');
  return `${year}.${Number(edition) + 1}`;
}
