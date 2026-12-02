/**
 * Asynchronous runtime utilities coordinating Promises, legacy callbacks,
 * microtask/macrotask event-loop scheduling, and hoisting-safe helpers.
 */

export type NodeStyleCallback<T> = (err: Error | null, result?: T) => void;

/**
 * Wraps a traditional error-first callback API into a modern Promise chain.
 */
export function promisifyCallback<T>(
  executor: (callback: NodeStyleCallback<T>) => void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    executor((err, result) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(result as T);
    });
  });
}

/**
 * Yields control back to the browser event loop (macrotask queue) so UI renders
 * stay responsive between heavy telemetry transformations.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Schedules a high-priority callback on the Promise microtask queue before the next repaint.
 */
export function scheduleMicrotask(task: () => void): void {
  Promise.resolve().then(task);
}

/**
 * Executes an async operation with exponential backoff using hoisting-safe
 * block-scoped declarations (`const`/`let`) rather than function-scoped `var`.
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  attempts: number = 2,
  delayMs: number = 150
): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * (i + 1)));
      }
    }
  }
  throw lastError;
}

/**
 * Function declarations are hoisted cleanly across module scope while arrow
 * helpers stay strictly block-scoped inside TDZ (Temporal Dead Zone).
 */
export function formatCompactUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
