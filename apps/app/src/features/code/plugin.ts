import { withPageDoc } from "@/features/export/content";
import type { AppContext, Plugin } from "@/plugins/types";
import { CodePane } from "./CodePane";
import { LANGUAGES, languageOf } from "./languages";

/** The page's code as a file of its language. */
async function codeFile(id: string, workspace: string) {
  return withPageDoc(id, (doc) => ({ code: doc.getText("code").toString(), language: languageOf(doc.getMap<string>("settings").get("language")) }), workspace);
}

export const codePlugin: Plugin = {
  id: "code",
  name: "Code pages",
  description: "Pages of code, and code blocks in notes: Python, JavaScript, TypeScript, SQL, C++ and Java run right here, with their output below",
  kinds: [{ kind: "code", label: "New code page", icon: "code", other: true }],
  pageViews: [{ kind: "code", component: CodePane }],
  slashItems: LANGUAGES.map(({ value, label, extension }) => ({
    title: label,
    hint: `\`\`\`${value}`,
    description: "Code that runs in the note",
    icon: "code" as const,
    group: "Code",
    keywords: [value, extension, "code", "run"],
    apply: (chain) => chain.setCodeBlock({ language: value }),
  })),
  // A format's extension is fixed, so each language has its own.
  exporters: LANGUAGES.map(({ label, extension }) => ({
    id: `code-${extension}`,
    label: `${label} file (.${extension})`,
    extension,
    kinds: ["code" as const],
    async build(node: { id: string }, app: AppContext) {
      const { code } = await codeFile(node.id, app.workspace);
      return new Blob([code], { type: "text/plain;charset=utf-8" });
    },
  })),
  commands: [{ id: "code.new", title: "New code page", keywords: ["python", "javascript", "typescript", "sql", "c++", "java", "script", "run", "program"], run: (app) => app.create("code") }],
};
