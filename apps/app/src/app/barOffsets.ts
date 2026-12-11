// The phone's status bar sits over the top of the page (the app draws edge to
// edge). The tabs row leaves room for it, but a row stuck at the top once the
// tabs scroll away would sit behind it, so it sticks that far lower.
const STATUS_BAR = "env(safe-area-inset-top)";

/**
 * Where the sticky box of phone bars stops, given each row's height and how
 * many rows, counted from the bottom, stay. `top` pulls the rows that go out
 * of view; `pinned` is the height the rows that stay cover, for scroll padding
 * and for sliding them away; `total` is every row together.
 */
export function barOffsets(heights: number[], stuck: number): { top: string; pinned: string; total: string } {
  const total = heights.reduce((a, b) => a + b, 0);
  const going = heights.slice(0, heights.length - stuck).reduce((a, b) => a + b, 0);
  // Nothing goes: the tabs row stays on top and already holds the status bar's room.
  if (!going) return { top: "0px", pinned: `${total}px`, total: `${total}px` };
  return { top: `calc(${STATUS_BAR} - ${going}px)`, pinned: `calc(${total - going}px + ${STATUS_BAR})`, total: `${total}px` };
}
