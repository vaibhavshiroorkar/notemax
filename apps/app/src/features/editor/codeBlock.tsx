import { useEffect, useRef, useState } from "react";
import { Extension } from "@tiptap/core";
import CodeBlockLowlight, { type CodeBlockLowlightOptions } from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { createLowlight } from "lowlight";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import { CodeOutput } from "@/features/code/CodeOutput";
import { runnable } from "@/features/code/languages";
import { readsInput } from "@/features/code/run";
import { useRun } from "@/features/code/useRun";
import { Icon } from "@/ui/Icon";
import { copyText } from "@/ui/clipboard";

// Code blocks in notes: colored by language, with a language picker and a
// copy button on top. The node keeps the name "codeBlock" and its "language"
// setting, so notes written before read the same. A block in a language that
// runs also has a Run button. What it prints is never part of the note, so it
// does not sync and is gone when the note closes.

/** Sent to a block's own element to run it. */
const RUN = "notemax-run";

const lowlight = createLowlight({ bash, cpp, css, java, javascript, json, markdown, python, sql, typescript, xml });

const CHOICES: [string, string][] = [
  ["", "Plain text"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["python", "Python"],
  ["java", "Java"],
  ["cpp", "C++"],
  ["sql", "SQL"],
  ["json", "JSON"],
  ["bash", "Shell"],
  ["css", "CSS"],
  ["xml", "HTML"],
  ["markdown", "Markdown"],
];

function CodeBlockView({ node, updateAttributes, editor, extension }: ReactNodeViewProps) {
  const [copied, setCopied] = useState(false);
  const [stdin, setStdin] = useState("");
  const [showInput, setShowInput] = useState(false);
  const { lines, running, start, clear } = useRun();
  const wrapper = useRef<HTMLDivElement>(null);
  const written = (node.attrs.language as string | null) ?? "";
  const runs = runnable(written);
  const language = runs ?? written;
  const canRun = runs !== null && editor.isEditable;
  const runCode = (reset = false) => {
    if (runs && canRun) start(runs, node.textContent, { stdin, page: (extension.options as CodeBlockOptions).page, reset });
  };
  const latest = useRef(runCode);
  latest.current = runCode;
  useEffect(() => {
    const element = wrapper.current;
    const listener = () => latest.current();
    element?.addEventListener(RUN, listener);
    return () => element?.removeEventListener(RUN, listener);
  }, []);
  const known = CHOICES.some(([value]) => value === language);
  return (
    <NodeViewWrapper as="div" ref={wrapper} className="code-block" data-runs={canRun || undefined}>
      <div className="code-block-bar" contentEditable={false}>
        <select aria-label="Code language" value={known ? language : ""} disabled={!editor.isEditable} onChange={(event) => updateAttributes({ language: event.target.value || null })}>
          {!known && <option value="">{language}</option>}
          {CHOICES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {canRun &&
          (running ? (
            <button type="button" className="link-button" onClick={() => running.stop()}>
              Stop
            </button>
          ) : (
            <button type="button" className="link-button" title="Run (Ctrl+Enter)" onClick={() => runCode()}>
              Run
            </button>
          ))}
        {canRun && runs === "sql" && !running && (
          <button type="button" className="link-button" title="Run with an empty database" onClick={() => runCode(true)}>
            Run from empty
          </button>
        )}
        {canRun && readsInput(runs) && (
          <button type="button" className="link-button" aria-expanded={showInput} onClick={() => setShowInput(!showInput)}>
            Input
          </button>
        )}
        {lines.length > 0 && !running && (
          <button type="button" className="link-button" onClick={clear}>
            Clear output
          </button>
        )}
        <button
          type="button"
          className="icon-button code-block-copy"
          aria-label={copied ? "Copied" : "Copy code"}
          title={copied ? "Copied" : "Copy code"}
          onClick={() =>
            void copyText(node.textContent, "the code").then((done) => {
              if (!done) return;
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            })
          }
        >
          <Icon name="copy" />
        </button>
      </div>
      <pre>
        <NodeViewContent<"code"> as="code" className={language ? `language-${language}` : undefined} />
      </pre>
      {(lines.length > 0 || (canRun && showInput)) && (
        <div className="code-block-result" contentEditable={false}>
          {canRun && showInput && readsInput(runs) && (
            <label className="code-stdin">
              <span>Input, read a line at a time by input()</span>
              <textarea value={stdin} spellCheck={false} rows={3} aria-label="Input" onChange={(event) => setStdin(event.target.value)} />
            </label>
          )}
          {lines.length > 0 && <CodeOutput lines={lines} />}
        </div>
      )}
    </NodeViewWrapper>
  );
}

interface CodeBlockOptions extends CodeBlockLowlightOptions {
  /** The note's id: its SQL blocks share one database. */
  page: string;
}

export const CodeBlock = CodeBlockLowlight.extend<CodeBlockOptions>({
  addOptions() {
    return { ...this.parent!(), page: "" };
  },

  addNodeView() {
    // A span, not the usual div: the browser splits a div when several lines are
    // put in at once (a phone keyboard's paste), and all but the first are lost.
    return ReactNodeViewRenderer(CodeBlockView, { contentDOMElementTag: "span" });
  },
}).configure({ lowlight, defaultLanguage: null });

/** Ctrl+Enter runs the block the cursor is in. First in line, since the editor's own Ctrl+Enter leaves the block. */
export const RunCode = Extension.create({
  name: "runCode",
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== CodeBlock.name || !runnable(($from.parent.attrs.language as string | null) ?? "")) return false;
        const block = editor.view.nodeDOM($from.before());
        const element = block instanceof HTMLElement ? block.closest(".code-block") ?? block.querySelector(".code-block") : null;
        return element ? (element.dispatchEvent(new CustomEvent(RUN)), true) : false;
      },
    };
  },
});
