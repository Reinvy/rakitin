export interface SpinnerOptions {
  message?: string;
  text?: string;
  color?: string;
  frames?: string[];
  interval?: number;
}

export class Spinner {
  message: string;
  color: string;
  frames: string[];
  interval: number;
  constructor(options?: string | SpinnerOptions);
  get text(): string;
  set text(value: string);
  start(message?: string): this;
  stop(finalMessage?: string, success?: boolean): this;
  succeed(message?: string): this;
  fail(message?: string): this;
  warn(message?: string): this;
  info(message?: string): this;
  setMessage(message: string): this;
  setColor(color: string): this;
  isSpinning(): boolean;
}

export interface ProgressBarOptions {
  total?: number;
  current?: number;
  width?: number;
  showPercentage?: boolean;
  showLabel?: boolean;
  label?: string;
  prefix?: string;
  suffix?: string;
  color?: string;
  completeColor?: string;
}

export class ProgressBar {
  total: number;
  current: number;
  width: number;
  showPercentage: boolean;
  showLabel: boolean;
  label: string;
  prefix: string;
  suffix: string;
  color: string;
  completeColor: string;
  constructor(options?: ProgressBarOptions);
  toString(): string;
  render(): void;
  update(current: number, label?: string | null): void;
  increment(amount?: number, label?: string | null): void;
  complete(message?: string): void;
  reset(): void;
}

export interface StepProgressOptions {
  showNumbers?: boolean;
  showIcons?: boolean;
  indentation?: number;
}

export interface StepProgressStep {
  id: number;
  name: string;
  status: "pending" | "active" | "complete" | "error";
  message: string;
}

export class StepProgress {
  steps: StepProgressStep[];
  currentStepIndex: number;
  showNumbers: boolean;
  showIcons: boolean;
  indentation: number;
  constructor(steps?: string[], options?: StepProgressOptions);
  start(stepId: number | string, message?: string): this;
  complete(message?: string): this;
  error(message?: string): this;
  reset(): void;
  getCurrentStep(): StepProgressStep | null;
  getSteps(): StepProgressStep[];
  isComplete(): boolean;
}

export function createSpinner(options?: string | SpinnerOptions): Spinner;
export function createProgressBar(options?: ProgressBarOptions): ProgressBar;
export function createStepProgress(
  steps?: string[],
  options?: StepProgressOptions
): StepProgress;

export const SPINNER_FRAMES: string[];
export const CHECKMARK: string;
export const CROSS: string;
export const ARROW: string;
export const COLORS: Record<string, string>;
