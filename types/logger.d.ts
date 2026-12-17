import type { LogLevel } from "./internal";

export type { LogLevel } from "./internal";

export interface LoggerOptions {
  level?: LogLevel | number;
  enableColors?: boolean;
  enableTimestamp?: boolean;
  enableFileLogging?: boolean;
  logFilePath?: string;
  prefix?: string;
}

export interface LoggerConfig {
  level: number;
  enableColors: boolean;
  enableTimestamp: boolean;
  enableFileLogging: boolean;
  logFilePath: string;
  prefix: string;
}

export const LOG_LEVELS: Record<string, number>;
export const SYMBOLS: Record<string, string>;
export const COLORS: Record<string, string>;

export class Logger {
  config: LoggerConfig;
  _cache: Map<string, unknown>;
  constructor(config?: LoggerOptions);
  shouldLog(level: number): boolean;
  getTimestamp(): string;
  applyColor(message: string, color: string): string;
  formatMessage(
    level: string,
    message: string,
    options?: { prefix?: boolean }
  ): string;
  writeToFile(message: string): void;
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  success(...args: unknown[]): void;
  child(childPrefix: string): Logger;
  setLevel(level: LogLevel | number): void;
  enableFileLogging(filePath?: string): void;
  disableFileLogging(): void;
  setColors(enabled: boolean): void;
  setTimestamp(enabled: boolean): void;
  static getInstance(name?: string, config?: LoggerOptions): Logger;
  static clearInstances(): void;
}

export interface LoggerInstance extends Logger {
  Logger: typeof Logger;
  LOG_LEVELS: typeof LOG_LEVELS;
  SYMBOLS: typeof SYMBOLS;
  COLORS: typeof COLORS;
}

declare const logger: LoggerInstance;
export default logger;
