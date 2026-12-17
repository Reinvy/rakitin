export interface TemplateEngineOptions {
  enableCache?: boolean;
  locals?: Record<string, unknown>;
  ejsOptions?: Record<string, unknown>;
}

export class TemplateEngine {
  enableCache: boolean;
  locals: Record<string, unknown>;
  ejsOptions: Record<string, unknown>;
  maxCacheSize: number;
  constructor(options?: TemplateEngineOptions);
  get cacheSize(): number;
  render(template: string, data?: Record<string, unknown>): string;
  renderFile(filePath: string, data?: Record<string, unknown>): string;
  clearCache(): void;
}

export function renderTemplate(
  template: string,
  data?: Record<string, unknown>
): string;
export const defaultEngine: TemplateEngine;
