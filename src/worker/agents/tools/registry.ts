/**
 * All tools there are. Each one reads or drafts. None can decide, send a
 * message, change a record or reach the policy system, so no instruction hidden
 * in a document can make an agent do any of that.
 */
import { brokerTools } from './broker-tools';
import { caseTools } from './case-tools';
import { documentTools } from './document-tools';
import { evidenceTools } from './evidence-tools';
import { guideTools } from './guide-tools';
import { registerTools } from './register-tools';
import type { ToolRegistry } from './tool';

export const TOOLS: ToolRegistry = { ...documentTools, ...guideTools, ...caseTools, ...registerTools, ...brokerTools, ...evidenceTools };
