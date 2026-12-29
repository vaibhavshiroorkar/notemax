import { useEffect, useRef, useState } from "react";
import type { Language } from "./languages";
import { run, type Line, type Run, type RunOptions } from "./run";

/** Runs code and keeps what it printed, for a code page and for a block in a note. */
export function useRun() {
  const [lines, setLines] = useState<Line[]>([]);
  const [running, setRunning] = useState<Run | null>(null);
  const current = useRef<Run | null>(null);
  // Code left running in a closed page would hold up every later run of its language.
  useEffect(() => () => current.current?.stop(), []);

  const start = (language: Language, code: string, options: RunOptions) => {
    if (current.current) return;
    setLines([]);
    let begun = performance.now();
    // A newer download bar takes the place of the last, so the output shows one.
    const add = (line: Line) => setLines((all) => (line.kind === "progress" && all.at(-1)?.kind === "progress" ? [...all.slice(0, -1), line] : [...all, line]));
    // The time spent waiting for another run is not this one's.
    const mine = run(language, code, add, { ...options, onStart: () => (begun = performance.now()) });
    current.current = mine;
    setRunning(mine);
    void mine.done.then(() => {
      current.current = null;
      setRunning(null);
      add({ kind: "info", text: `Done in ${Math.round(performance.now() - begun)} ms.` });
    });
  };

  return { lines, running, start, clear: () => setLines([]) };
}
