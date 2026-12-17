import type {
  EnvMergeVerdict,
  JsonUpdateVerdict,
  OverwriteVerdict,
  PlanEntry,
  WriteVerdict,
} from "./internal";

export type {
  EnvMergeVerdict,
  JsonUpdateVerdict,
  OverwriteVerdict,
  PlanEntry,
  WriteVerdict,
} from "./internal";

export interface SafetyRuntime {
  dryRun: boolean;
  overwrite: boolean;
  plan: PlanEntry[];
}

export const runtime: SafetyRuntime;
export function setDryRun(enabled: boolean): void;
export function isDryRun(): boolean;
export function setOverwrite(enabled: boolean): void;
export function isOverwrite(): boolean;
export function beginPlan(): void;
export function resetPlan(): void;
export function getPlan(): PlanEntry[];
export function backupPathFor(filePath: string): string;
export function writeFileIfNotExistsSafe(
  filePath: string,
  content?: string,
  overrides?: { dryRun?: boolean; overwrite?: boolean }
): WriteVerdict;
export function overwriteWithBackup(
  filePath: string,
  content: string,
  overrides?: { dryRun?: boolean }
): OverwriteVerdict;
export function writeOutcome(
  result: { skipped?: string | null } | null | undefined
): "created" | "skipped";
export function updateJsonFile(
  filePath: string,
  mutator: (obj: Record<string, unknown>) => Record<string, unknown> | false,
  overrides?: { dryRun?: boolean }
): JsonUpdateVerdict;
export function mergeEnvExample(
  root: string,
  marker: string,
  content: string,
  overrides?: { dryRun?: boolean }
): EnvMergeVerdict;
export function buildMarkedBlock(options: {
  existing: string | null;
  startToken: string;
  endToken: string;
  inner?: string;
  header?: string;
  eofFallback?: string;
  commentPrefix?: string;
}): { content: string; action: "create" | "inject" | "append" };
export function buildRoutesContent(
  existing: string | null,
  routeLines: string
): { content: string; action: "create" | "inject" | "append" };

export const ROUTES_BLOCK_START: string;
export const ROUTES_BLOCK_END: string;
export const RESOURCE_BLOCK_START: string;
export const RESOURCE_BLOCK_END: string;
export const GRAPHQL_BLOCK_START: string;
export const GRAPHQL_BLOCK_END: string;
export const WS_BLOCK_START: string;
export const WS_BLOCK_END: string;
export const MAIN_ROUTER_HEADER: string;
