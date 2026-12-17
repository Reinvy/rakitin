/**
 * Shared internal TypeScript declarations for rakitin subpath typings.
 */

export type ORMName = "none" | "prisma" | "sequelize" | "mongoose" | "typeorm";
export type Architecture = "simple" | "modular";
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";
export type Preset = "basic" | "intermediate" | "advanced";
export type ModuleTemplate = "crud" | "readonly" | "graphql" | "realtime";
export type LogLevel = "debug" | "info" | "warn" | "error" | "success" | "silent";
export type NameKind =
  | "module"
  | "middleware"
  | "config"
  | "util"
  | "resource"
  | "validator"
  | "plugin";

/** One entry of a `--dry-run` plan. */
export interface PlanEntry {
  op: "create" | "overwrite" | "mkdir" | "install";
  path: string;
  backup?: string | null;
}

/** Verdict of `writeFileIfNotExistsSafe`. */
export interface WriteVerdict {
  written: boolean;
  skipped: "exists" | null;
  backedUp?: boolean;
  backupPath?: string | null;
}

/** Verdict of `overwriteWithBackup`. */
export interface OverwriteVerdict {
  written: boolean;
  backedUp: boolean;
  backupPath: string | null;
}

/** Verdict of `updateJsonFile`. */
export interface JsonUpdateVerdict extends OverwriteVerdict {
  skipped: "unchanged" | null;
  value: Record<string, unknown>;
}

/** Verdict of `mergeEnvExample`. */
export interface EnvMergeVerdict {
  written: boolean;
  skipped: "marker-exists" | null;
  path: string;
}

/** What every generator returns. */
export interface GenerateResult {
  created: string[];
  skipped: string[];
  data?: Record<string, unknown>;
  nextSteps?: string[];
}

/** The unified result envelope printed by every command. */
export interface ResultEnvelope {
  ok: boolean;
  created: string[];
  skipped: string[];
  plan?: PlanEntry[];
  nextSteps: string[];
  message?: string;
  data?: unknown;
  error?: string;
}

/** Verdict of the dependency installer. */
export interface InstallResult {
  success: boolean;
  installed: string[];
  skipped: string[];
  failed: string[];
}

/** A child process invocation spec - never a shell string. */
export interface CommandSpec {
  command: string;
  args: string[];
}

/** Normalized CLI context built from yargs argv. */
export interface RakitinContext {
  root: string;
  json: boolean;
  configError: Error | null;
  yes: boolean;
  overwrite: boolean;
  dryRun: boolean;
  install: boolean;
  pm: PackageManager | null;
  preset: Preset;
  arch: Architecture;
  orm: ORMName;
  ormExplicit: boolean;
  generateValidationLayer: boolean;
  generateTestFiles: boolean;
  express?: boolean;
  force: boolean;
  autoIntegrateRouter: boolean;
  name: string | null;
  module: string | null;
  kind: string | null;
  customName: string | null;
  resource: string | null;
  fields: string | null;
  fromModule: string | null;
  common: boolean;
  all: boolean;
  template: string;
  withTests: boolean;
  withValidation?: boolean;
  title: string | null;
  apiVersion: string | null;
  auth?: boolean;
  pagination: boolean;
  filtering: boolean;
  wsPath: string;
  middleware: string | string[] | null;
  spec: string | null;
  configValues: Record<string, unknown>;
}

/** Conventional project paths for a root. */
export interface ProjectPaths {
  root: string;
  basePath: string;
  modulesPath: string;
  sharedPath: string;
  appRoutesPath: string;
  docsPath: string;
  prismaPath: string;
}

/** Naming variants computed by `getModuleVariants`. */
export interface ModuleVariants {
  raw: string;
  kebab: string;
  pascal: string;
  camel: string;
  snake: string;
  constant: string;
  identifier: string;
}

/** Canonical `.rakitinrc.json` v3 shape. */
export interface RakitinConfig {
  $schema?: string;
  version: number;
  preset: Preset | null;
  arch: Architecture | null;
  orm: ORMName | null;
  packageManager: PackageManager | null;
  autoIntegrateRouter: boolean;
  generateValidationLayer: boolean;
  generateTestFiles: boolean;
  plugins: string[];
}

export interface ModuleInfo {
  dirName: string;
  name: string;
  architecture: Architecture | null;
}

export interface DetectedProject {
  root: string;
  detectedAt: string;
  packageJsonError: string | null;
  isNpmProject: boolean;
  packageName: string | null;
  nodeEngine: string | null;
  hasExpress: boolean;
  expressVersion: string | null;
  packageManager: PackageManager | null;
  dependencies: Record<string, string>;
  ormsInstalled: Record<string, boolean>;
  structure: {
    hasAppBase: boolean;
    modulesDirExists: boolean;
    modules: ModuleInfo[];
    modularCount: number;
    simpleCount: number;
    mixedArchitectures: boolean;
    hasMainRouter: boolean;
    routerPath: string;
    routerHasMarkers: boolean;
    availableMiddlewares: string[];
  };
  config: {
    file: string | null;
    preset: string | null;
    orm: string | null;
    defaultArchitecture: string | null;
  };
}

export type HookName =
  | "preGenerate"
  | "postGenerate"
  | "preInstall"
  | "postInstall"
  | "onError";

export interface PluginHook {
  (ctx: unknown, ...args: unknown[]): unknown;
}

export interface PluginHooks {
  preGenerate: Array<(ctx: unknown) => unknown>;
  postGenerate: Array<(ctx: unknown, result: unknown) => unknown>;
  preInstall: Array<(ctx: unknown) => unknown>;
  postInstall: Array<(ctx: unknown, result: unknown) => unknown>;
  onError: Array<(ctx: unknown, error: unknown) => unknown>;
}

export interface PluginGeneratorSpec {
  describe?: string;
  generate: (ctx: unknown, args: unknown) => Promise<GenerateResult> | GenerateResult;
}

export interface PluginCommandSpec {
  name: string;
  describe?: string;
  builder?: (yargsInstance: unknown) => unknown;
  handler: (argv: unknown, ctx: unknown) => Promise<unknown> | unknown;
}

export interface PluginManifest {
  apiVersion: number;
  name: string;
  version?: string;
  description?: string;
  generators?: Record<string, PluginGeneratorSpec>;
  commands?: PluginCommandSpec[];
  hooks?: Partial<Record<HookName, (...args: unknown[]) => unknown>>;
  dependencies?: Record<string, string[]>;
}

export interface PluginRecord {
  name: string;
  version: string | null;
  description: string;
  entry: string;
  resolved: string | null;
  generators: string[];
  commands: string[];
  hooks: string[];
}

export interface PluginGeneratorRecord {
  id: string;
  plugin: string;
  describe: string;
  generate: PluginGeneratorSpec["generate"];
}

export interface PluginCommandRecord {
  name: string;
  describe: string;
  builder?: (yargsInstance: unknown) => unknown;
  handler: (argv: unknown, ctx: unknown) => Promise<unknown> | unknown;
  plugin: string;
}

export interface PluginRegistry {
  plugins: PluginRecord[];
  errors: Array<{ entry: string; message: string }>;
  generators: Record<string, PluginGeneratorRecord>;
  commands: PluginCommandRecord[];
  hooks: PluginHooks;
  extraKinds: Record<string, string[]>;
}

export interface PluginLoadResult {
  plugins: PluginRecord[];
  errors: Array<{ entry: string; message: string }>;
  registry: PluginRegistry;
}
