import type { ModuleVariants, NameKind } from "./internal";

export type { ModuleVariants, NameKind } from "./internal";

export function toPascalCase(str: string): string;
export function toCamelCase(str: string): string;
export function toKebabCase(str: string): string;
export function toSnakeCase(str: string): string;
export function toTitleCase(str: string): string;
export function toConstantCase(str: string): string;
export function normalizeModuleName(moduleName: string): string;
export function getModuleVariants(moduleName: string): ModuleVariants;
export function toIdentifier(
  str: string,
  options?: { casing?: "camel" | "pascal" | "constant" }
): string;
export function toSafeFileName(str: string): string;
export function assertSafeName(kind: NameKind, raw: string): string;
export function sanitizeFieldName(raw: string): string;
export function toFieldIdentifier(raw: string): string;
export const RESERVED_WORDS: Set<string>;
export function clearNamingCaches(): void;
