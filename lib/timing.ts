/**
 * Server timings for test copies (preview deployments only, never live):
 * one log line per screen, e.g. "[timing] /activity total=412ms auth=3ms entries=180ms".
 * Read them in Vercel's runtime logs to see where a slow screen spends its time.
 */
const enabled = process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV === "development";

export function timer(route: string) {
  const start = performance.now();
  const marks: string[] = [];
  return {
    async t<T>(label: string, work: PromiseLike<T>): Promise<T> {
      const s = performance.now();
      const value = await work;
      marks.push(`${label}=${Math.round(performance.now() - s)}ms`);
      return value;
    },
    done() {
      if (enabled) console.log(`[timing] ${route} total=${Math.round(performance.now() - start)}ms ${marks.join(" ")}`);
    },
  };
}
