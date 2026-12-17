import type {
  Architecture,
  ORMName,
  PackageManager,
  Preset,
  RakitinConfig,
} from "./internal";

export type {
  Architecture,
  ORMName,
  PackageManager,
  Preset,
  RakitinConfig,
} from "./internal";

export interface ConfigSource {
  source: string;
  timestamp: string;
}

export interface ConfigSchemaRule {
  required?: boolean;
  type?: string;
  enum?: unknown[];
}

export class Config {
  constructor(initialConfig?: Partial<RakitinConfig>);
  load(root?: string): this;
  reload(root?: string): this;
  reset(): this;
  get<T = unknown>(key: string, defaultValue?: T): T;
  set(key: string, value: unknown): this;
  has(key: string): boolean;
  hasExplicit(key: string): boolean;
  explicitKeys(): string[];
  all(): RakitinConfig & Record<string, unknown>;
  toJSON(): RakitinConfig & Record<string, unknown>;
  getSources(): ConfigSource[];
  child(prefix: string): Config;
  validate(schema: Record<string, ConfigSchemaRule>): {
    valid: boolean;
    errors: string[];
  };
}

export function createConfig(initialConfig?: Partial<RakitinConfig>): Config;
export const DEFAULT_CONFIG: RakitinConfig;
export const CONFIG_FILES: string[];
export const CONFIG_KEYS: string[];
export const PRESETS: Preset[];
