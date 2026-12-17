/**
 * TypeScript definitions for the rakitin package root (v3).
 *
 * Subpath modules have their own declarations (`types/config.d.ts`,
 * `types/naming.d.ts`, `types/safety.d.ts`, `types/utils.d.ts`,
 * `types/logger.d.ts`, `types/ui.d.ts`, `types/progress.d.ts`,
 * `types/template.d.ts`, `types/template-engine.d.ts`). This file declares
 * the root namespace object and re-exports shared interfaces.
 */

import type {
  DetectedProject,
  InstallResult,
  PackageManager,
  PluginCommandRecord,
  PluginGeneratorRecord,
  PluginHooks,
  PluginLoadResult,
  PluginRegistry,
  RakitinContext,
  ResultEnvelope,
} from "./internal";
import type * as ConfigModule from "./config";
import type * as NamingModule from "./naming";
import type * as SafetyModule from "./safety";

export * from "./internal";

/** Package version string (`package.json#version`). */
export const version: string;

/** Human-readable project summary used by the bare CLI command. */
export const bareSummary: (
  context?: Partial<RakitinContext>
) => ResultEnvelope;

/** Configuration loader namespace (`rakitin/config`). */
export const config: typeof ConfigModule;

/** Naming helpers namespace (`rakitin/naming`). */
export const naming: typeof NamingModule;

/** Safety layer namespace (`rakitin/safety`). */
export const safety: typeof SafetyModule;

/** Project detector namespace. */
export const project: {
  detectProject: (root?: string) => DetectedProject;
  readPackageJson: (root: string) => Record<string, unknown> | null;
};

/** Command-layer namespace (every export of `lib/commands/index.js`). */
export const commands: {
  initCommand: (context?: Partial<RakitinContext>) => Promise<ResultEnvelope>;
  addCommand: (
    thing: string,
    name: string | undefined,
    context?: Partial<RakitinContext>
  ) => Promise<ResultEnvelope>;
  integrateCommand: (options?: {
    middleware?: string | string[] | null;
    root?: string;
    plannedModules?: unknown[];
  }) => Promise<ResultEnvelope>;
  recipeCommand: (
    name: string,
    context?: Partial<RakitinContext>
  ) => Promise<ResultEnvelope>;
  configCommand: (
    argv: Record<string, unknown>,
    context?: Partial<RakitinContext>
  ) => Promise<ResultEnvelope>;
  infoCommand: (context?: Partial<RakitinContext>) => ResultEnvelope;
  bareSummary: (context?: Partial<RakitinContext>) => ResultEnvelope;
  doctorCommand: (context?: Partial<RakitinContext>) => Promise<ResultEnvelope>;
  listCommand: (context?: Partial<RakitinContext>) => ResultEnvelope;
  pluginCommand: (
    action: string,
    spec: string | undefined,
    context?: Partial<RakitinContext>
  ) => Promise<ResultEnvelope>;
  buildContext: (argv?: Record<string, unknown>) => RakitinContext;
  printResult: (
    result?: Partial<ResultEnvelope>,
    context?: Partial<RakitinContext> | null
  ) => void;
  printFailure: (error: unknown, json?: boolean) => void;
  enableJsonMode: () => void;
};

/** Dependency manifest namespace. */
export const deps: {
  KIND_DEPENDENCIES: Record<string, string[]>;
  DEV_KINDS: Set<string>;
  ORM_KINDS: Record<string, string>;
  resolvePackagesForKinds: (
    kinds: string[],
    extraKinds?: Record<string, string[]>
  ) => { packages: string[]; devPackages: string[]; unknownKinds: string[] };
  ensureDependencies: (
    kinds?: string[],
    options?: {
      pm?: PackageManager;
      install?: boolean;
      dev?: boolean;
      silent?: boolean;
      extraKinds?: Record<string, string[]>;
      root?: string;
    }
  ) => Promise<InstallResult>;
  ormToKind: (orm: string) => string;
};

/** Plugin host namespace. */
export const plugins: {
  createRegistry: () => PluginRegistry;
  loadPlugins: (options?: {
    root?: string;
    config?: unknown;
    logger?: unknown;
  }) => PluginLoadResult;
  getHooks: (ctx?: unknown) => PluginHooks;
  buildPluginContext: (
    context?: unknown,
    pluginArgs?: unknown
  ) => Record<string, unknown>;
  getGenerators: (ctx?: unknown) => Record<string, PluginGeneratorRecord>;
  getExtraKinds: (ctx?: unknown) => Record<string, string[]>;
  getPluginCommands: (ctx?: unknown) => PluginCommandRecord[];
  resolveEntry: (entry: string, root: string) => string;
  resetPlugins: () => void;
};
