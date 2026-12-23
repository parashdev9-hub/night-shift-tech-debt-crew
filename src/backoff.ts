export interface BackoffOptions {
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly maxAttempts?: number;
  readonly jitterRatio?: number;
  readonly sleepFn?: (ms: number) => Promise<void>;
  readonly onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

const RATE_LIMIT_PATTERNS = [
  /\b429\b/i,
  /rate[-_\s]?limit/i,
  /too many requests/i,
  /resource[_\s]?exhausted/i,
  /quota/i,
  /retry[-_\s]?after/i
];

export function isRateLimitError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : JSON.stringify(error ?? "");
  return RATE_LIMIT_PATTERNS.some((pattern) => pattern.test(message));
}

export function computeBackoffDelayMs(
  attempt: number,
  {
    baseDelayMs = 30_000,
    maxDelayMs = 900_000,
    jitterRatio = 0.2
  }: Pick<BackoffOptions, "baseDelayMs" | "maxDelayMs" | "jitterRatio"> = {}
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
  const jitterRange = exponential * jitterRatio;
  const jitter = (Math.random() * 2 - 1) * jitterRange;
  return Math.max(100, Math.round(exponential + jitter));
}

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRateLimitBackoff<T>(
  operation: () => Promise<T>,
  options: BackoffOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 5;
  const sleepFn = options.sleepFn ?? defaultSleep;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      attempt += 1;
      if (!isRateLimitError(error) || attempt >= maxAttempts) {
        throw error;
      }
      const delayMs = computeBackoffDelayMs(attempt, options);
      options.onRetry?.({ attempt, delayMs, error });
      await sleepFn(delayMs);
    }
  }
}
