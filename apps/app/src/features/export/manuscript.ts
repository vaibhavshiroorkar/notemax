import { readTree, type TreeNode } from "@notemax/core";
import type { AppContext } from "@/plugins/types";
import { registry } from "@/plugins/registry";
import { dataUrl, loadPictures, resolver } from "./content";
import type { DocxImage } from "./docx";
import { asPng, contents, partsOf, type Selection } from "./formats";
import { escapeHtml, htmlDocument, toHtml, toPlainText, type DocNode } from "./serialize";

export const defaults = {
  format: "epub", author: "", subtitle: "", language: "en", depth: 3, reference: "[reference]",
  size: 12, spacing: 2, indent: true, pages: true, breaks: true, paper: "A4", margin: 20,
};
export type Settings = typeof defaults;

export function verifyAccess(app: AppContext, id: string, ids: string[], selection: Selection) {
  const tree = readTree(app.doc);
  const root = tree.items.get(id);
  const allowed = new Set(root && tree.visible.has(id) ? [id, ...contents(root, selection).filter(row => !row.excluded).map(row => row.item.id)] : []);
  for (const key of [id, ...ids]) {
    if (!allowed.has(key) || registry.hidesText(tree.byId.get(key))) throw new Error("Access or contents changed. Review the selection again.");
  }
}

const supported = new Set("doc paragraph text hardBreak wikiLink heading blockquote bulletList orderedList listItem taskList taskItem codeBlock horizontalRule image".split(" "));

export async function prepare(node: TreeNode, app: AppContext, selection: Selection, settings: Settings, name: string, cover?: File) {
  const { parts, made } = await partsOf(node, app, { selection });
  const ids = parts.map(p => p.id!);
  const title = name.trim() || node.title || "Untitled";
  const { author, subtitle, format, depth } = settings;
  let language: string | undefined;
  try { language = Intl.getCanonicalLocales(settings.language.trim())[0]; } catch { language = undefined; }
  if (!language) throw new Error("Enter a language code, for example en or hi.");
  const warnings = new Map<string, Set<string>>();
  const pictures = await loadPictures(parts.map(p => p.body), made, app.workspace);
  const ready = new Map<string, DocxImage>();
  const urls = new Map<string, string>();
  const paths = new Map<string, string>();
  if (cover && format === "epub") {
    pictures.set("cover", { bytes: new Uint8Array(await cover.arrayBuffer()), name: cover.name, type: cover.type });
  }
  for (const [id, asset] of pictures) {
    try {
      const image = await asPng(asset);
      const ext = image.type === "image/jpeg" ? "jpeg" : image.type === "image/gif" ? "gif" : "png";
      ready.set(id, { ...image, ext });
      paths.set(id, "images/" + ready.size + "." + ext);
      urls.set(id, dataUrl({ ...image, name: asset.name }));
    } catch {
      if (id === "cover") throw new Error("Choose a readable cover image.");
    }
  }
  const r = resolver(app.tree, id => urls.get(id) ?? null);
  const epub = resolver(app.tree, id => paths.get(id) ?? null);
  const front = [subtitle, author].filter(Boolean).map(text => ({ type: "paragraph", content: [{ type: "text", text }] }));
  const coverNode = { type: "image", attrs: { asset: "cover", alt: title } };
  const intro: DocNode[] = urls.has("cover") ? [coverNode, ...front] : front;
  let words = 0;
  const sections = parts.map(part => {
    const id = part.id!;
    const issues = new Set<string>();
    let last = 0;
    const inspect = (child: DocNode) => {
      if (!supported.has(child.type)) issues.add(child.type + " may lose content or formatting.");
      if (child.type === "wikiLink" && !child.attrs?.targetId) {
        issues.add("Links outside the selection use the public replacement text.");
        child.attrs = { targetId: "", label: settings.reference };
      }
      if (child.type === "heading") {
        const level = Number(child.attrs?.level);
        if (level > last + 1) issues.add("Heading levels skip a step.");
        last = level;
      }
      if (child.type === "image") {
        if (!urls.has(String(child.attrs?.asset))) {
          issues.add("An unavailable or external image will be omitted.");
          child.attrs = {};
        } else if (!child.attrs?.alt) issues.add("An image has no description.");
      }
      child.content?.forEach(inspect);
    };
    inspect(part.body);
    const nodes = part.body.content ?? [];
    if (!nodes.length || (part.scene && nodes.length === 1)) issues.add("This page has no printable content.");
    if (issues.size) warnings.set(id, issues);
    words += toPlainText(part.body, r).split(/\s+/).filter(Boolean).length;
    return { ...part, nodes };
  });
  const heading = "<h1>" + escapeHtml(title) + "</h1>";
  const opening = heading + toHtml(intro, r);
  const body = sections.map(({ title, level, nodes }, i) => {
    const tag = "h" + Math.min(6, 2 + (level ?? 0));
    return '<section id="part' + i + '" class="' + (title && !level && settings.breaks ? "chapter" : "") + '">' +
      (title ? "<" + tag + ">" + escapeHtml(title) + "</" + tag + ">" : "") + toHtml(nodes, r) + "</section>";
  }).join("");
  const paper = settings.paper === "Letter" ? "Letter" : "A4";
  const css = "@page{size:" + paper + ";margin:" + settings.margin + "mm}body{overflow-wrap:anywhere;font-size:" +
    settings.size + "pt;line-height:" + settings.spacing + "}h1,h2,h3,h4,h5,h6{break-after:avoid}p{orphans:3;widows:3}" +
    "figure{break-inside:avoid}img{max-height:210mm;object-fit:contain}pre{white-space:pre-wrap}" +
    "@media print{body{margin:0;padding:0;max-width:none}}";
  const html = htmlDocument(title, opening + body).replace('lang="en"', 'lang="' + language + '"')
    .replace("</style>", (format === "epub" ? "" : css) + "</style>");
  let blob: Blob | undefined;
  if (format === "docx") {
    const { buildDocx } = await import("./docx");
    blob = buildDocx(title, [{ nodes: intro }, ...sections], { ...r, picture: id => ready.get(id) ?? null }, settings);
  } else if (format === "epub") {
    const { buildEpub } = await import("./epub");
    const chapters = sections.map(p => ({ title: p.title ?? title, level: p.level, scene: p.scene, html: toHtml(p.nodes, epub) }));
    if (chapters[0]?.title === title && !sections[0]?.title) chapters[0].html = toHtml(intro, epub) + chapters[0].html;
    else chapters.unshift({ title, level: 0, scene: false, html: toHtml(intro, epub) });
    const images = [...ready].map(([id, image]) => ({ ...image, type: "image/" + image.ext, path: paths.get(id)! }));
    blob = buildEpub(title, author, chapters, images, { language, depth, cover: paths.get("cover"), identifier: "urn:notemax:" + encodeURIComponent(node.id) });
  }
  verifyAccess(app, node.id, ids, selection);
  return { ids, warnings, html, title, words, blob };
}
