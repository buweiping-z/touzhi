import { collectBriefing } from './intelligence.js';
import { analyze } from './analyst.js';
import { decide } from './pm.js';
import type { FinalDecision } from '../models/agent-types.js';

export async function runPipeline(): Promise<FinalDecision> {
  return decide(analyze(await collectBriefing()));
}
