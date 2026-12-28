import { showToast } from "./toast";

/** Copies by answering a copy event. It needs a recent click or key, but no clipboard permission. */
function copyByEvent(text: string, html?: string): boolean {
  let answered = false;
  const answer = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/plain", text);
    if (html !== undefined) event.clipboardData.setData("text/html", html);
    event.preventDefault();
    // Or the editor would put its own selection there instead.
    event.stopImmediatePropagation();
    answered = true;
  };
  document.addEventListener("copy", answer, true);
  try {
    return document.execCommand("copy") && answered;
  } finally {
    document.removeEventListener("copy", answer, true);
  }
}

/**
 * Puts text on the clipboard, with formatting for apps that take it when
 * `html` is given. Some browsers and app windows refuse the clipboard API,
 * so a copy event is the second try. Throws when both are refused.
 */
export async function writeClipboard(text: string, html?: string): Promise<void> {
  try {
    if (html !== undefined && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    } else await navigator.clipboard.writeText(text);
  } catch (error) {
    console.warn("Clipboard API refused, trying a copy event:", error);
    if (!copyByEvent(text, html)) throw error;
  }
}

/** Copies text and says how it went: "Copied the link", or why it could not. */
export const copyText = (text: string, what: string): Promise<boolean> =>
  writeClipboard(text).then(
    () => (showToast(`Copied ${what}`), true),
    () => (showToast("Could not reach the clipboard"), false),
  );
