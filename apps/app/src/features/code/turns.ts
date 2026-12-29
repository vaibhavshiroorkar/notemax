import type { Run } from "./run";

/** Per language, settles when every run asked for so far is over. */
const busy = new Map<string, Promise<unknown>>();

/**
 * Starts a run when the ones before it with the same key are over. The runs
 * of a language share one worker, which answers one of them at a time.
 */
export function inTurn(key: string, start: () => Run, onWait: () => void): Run {
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => (finish = resolve));
  let current: Run | null = null;
  let stopped = false;
  const begin = () => {
    if (stopped) return;
    current = start();
    void current.done.then(finish);
  };

  const before = busy.get(key);
  // Those before it count too: this one can be stopped while they still run.
  const all = Promise.all([before, done]);
  busy.set(key, all);
  void all.then(() => busy.get(key) === all && busy.delete(key));

  if (before) {
    onWait();
    void before.then(begin);
  } else begin();

  return {
    stop() {
      stopped = true;
      if (current) current.stop();
      else finish();
    },
    done,
  };
}
