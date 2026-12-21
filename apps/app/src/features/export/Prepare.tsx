import { useEffect, useRef, useState, type ComponentProps } from "react";
import { createNode, moveNodes, ROOT, isInside } from "@notemax/core";
import type { Overlay } from "@/plugins/types";
import { unlocked } from "@/features/lock/lock";
import { Dialog } from "@/ui/Dialog";
import { isPhoneApp } from "@/platform/platform";
import { fileName } from "./content";
import { contents } from "./formats";
import { defaults, prepare, verifyAccess, type Settings } from "./manuscript";
import { printHtml, saveFile } from "./save";
import "./prepare.css";

type Props = ComponentProps<Overlay["component"]>;
type Review = Awaited<ReturnType<typeof prepare>>;

export function MakeBook({ app, options, onClose }: Props) {
  const [ids, setIds] = useState(options.ids as string[]);
  const [name, setName] = useState("");
  function move(i: number, to: number) {
    const next = [...ids];
    next.splice(to, 0, ...next.splice(i, 1));
    setIds(next);
  }
  return <Dialog label="Make a book" onClose={onClose} className="prepare">
    <h2 className="dialog-title">Make a book</h2>
    <label>Book title<input data-autofocus value={name} onChange={e => setName(e.target.value)} /></label>
    <p>Move these notes and their subpages into a new book. Links and history stay with each note.</p>
    {ids.map((id, i) => <div className="edition-row" key={id}>
      <span>{i + 1}. {app.tree.byId.get(id)?.title || "Untitled"}</span>
      <button className="button" disabled={!i} onClick={() => move(i, i - 1)}>Up</button>
      <button className="button" disabled={i === ids.length - 1} onClick={() => move(i, i + 1)}>Down</button>
    </div>)}
    <div className="dialog-actions"><button className="button" onClick={onClose}>Cancel</button>
      <button className="button button-primary" disabled={!name.trim() || ids.some(id => !app.tree.visible.has(id) || ids.some(parent => parent !== id && isInside(app.tree, id, parent)))} onClick={() => {
        let id = "";
        app.doc.transact(() => {
          id = createNode(app.doc, "book", ROOT, name.trim());
          moveNodes(app.doc, ids, id, null);
        });
        onClose();
        app.open(id);
      }}>Move into book</button></div>
  </Dialog>;
}

type Draft = {
  name: string; settings: Settings; cover?: File; skip: Set<string>; description: boolean; subpages: boolean;
};
let resume: { key: string; draft: Draft } | undefined;

function saved(key: string): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}");
    const result = { ...defaults };
    for (const field of Object.keys(result) as (keyof Settings)[]) {
      if (typeof value[field] === typeof defaults[field]) Object.assign(result, { [field]: value[field] });
    }
    return result;
  } catch { return defaults; }
}

export function Prepare({ app, options, onClose }: Props) {
  const id = String(options.id);
  const key = "edition:" + app.workspace + ":" + id;
  const root = app.tree.items.get(id);
  const node = app.tree.byId.get(id);
  const draft = resume?.key === key ? resume.draft : undefined;
  const [name, setName] = useState(draft?.name ?? node?.title ?? "");
  const [settings, set] = useState(() => draft?.settings ?? saved(key));
  const [cover, setCover] = useState<File | undefined>(draft?.cover);
  const [skip, setSkip] = useState(draft?.skip ?? new Set<string>());
  const [description, describe] = useState(draft?.description ?? false);
  const [subpages, include] = useState(draft?.subpages ?? false);
  const [review, show] = useState<Review>();
  const [busy, work] = useState(false);
  const [error, report] = useState("");
  const [accepted, accept] = useState(false);
  const [section, select] = useState("");
  const access = unlocked.use();
  useEffect(() => { resume = undefined; }, []);
  const frame = useRef<HTMLIFrameElement>(null);
  const selection = { skip, description, subpages };
  const { format } = settings;
  const pdf = format === "pdf";
  const book = root?.kind === "book";
  const rows = root ? contents(root, selection) : [];
  useEffect(() => {
    if (!review) return;
    try { verifyAccess(app, id, review.ids, selection); }
    catch { show(undefined); report("Access changed. Review your selection."); }
  }, [app.tree, review, access]);
  if (!node || !root) return <Dialog label="Prepare export" onClose={onClose}><button className="button" onClick={onClose}>Page unavailable. Close</button></Dialog>;
  const patch = (changes: Partial<Settings>) => set({ ...settings, ...changes });
  function choices(field: keyof Settings, label: string, values: number[]) {
    return <label>{label}<select value={String(settings[field])} onChange={e => patch({ [field]: Number(e.target.value) })}>
      {values.map(n => <option key={n}>{n}</option>)}</select></label>;
  }
  async function run(save: boolean) {
    if (!node) return;
    work(true);
    report("");
    try {
      if (save && review) {
        verifyAccess(app, id, review.ids, selection);
        if (review.blob) {
          if (!await saveFile(review.blob, fileName(review.title, format))) return;
          app.notify("Saved " + review.title);
        } else await printHtml(review.html);
        try {
          localStorage.setItem(key, JSON.stringify(settings));
          localStorage.setItem(key + ":" + format, JSON.stringify(settings));
        } catch {
          app.notify("Could not remember settings on this device.");
        }
        onClose();
      } else {
        accept(false);
        select("");
        show(await prepare(node, app, selection, settings, name, cover));
      }
    } catch (e) {
      show(undefined);
      report(e instanceof Error ? e.message : String(e));
    } finally { work(false); }
  }
  return <Dialog label="Prepare export" onClose={onClose} className="prepare">
    <div className="edition-row"><h2 className="dialog-title">{review ? "Review copy" : "Prepare export"}</h2>
      <button className="button" onClick={onClose}>Close</button></div>
    <div className="edition-content">
      {review ? <>
        <div className="edition-row">
          <span>{review.words.toLocaleString()} words</span>
          <select aria-label="Preview section" value={section} onChange={e => {
            select(e.target.value);
            const doc = frame.current?.contentDocument;
            if (e.target.value) doc?.getElementById(e.target.value)?.scrollIntoView();
            else frame.current?.contentWindow?.scrollTo(0, 0);
          }}>
            <option value="">Opening</option>
            {review.ids.map((page, i) => <option key={page} value={"part" + i}>{app.tree.byId.get(page)?.title || "Untitled"}</option>)}
          </select>
        </div>
        {!!review.warnings.size && <p>Open a section to fix it, then choose Prepare export on the original page to resume.</p>}
        {[...review.warnings].map(([page, messages]) => <p key={page}>
          <button className="button" onClick={() => { resume = { key, draft: { name, settings, cover, ...selection } }; onClose(); app.open(page); }}>{app.tree.byId.get(page)?.title || "Untitled"}</button> {[...messages].join(" ")}
        </p>)}
        <iframe title="Reading preview" ref={frame} sandbox="allow-same-origin" srcDoc={review.html} />
        <p>Reading preview. Final layout depends on {pdf ? "print settings" : format === "docx" ? "Word" : "the reader"}. Refresh to include later edits.</p>
        {!!review.warnings.size && <label><input type="checkbox" checked={accepted} onChange={e => accept(e.target.checked)} /> Continue with these changes</label>}
      </> : <fieldset disabled={busy} className="edition-form">
        <label>Purpose<select value={format} onChange={e => {
          const next = e.target.value;
          const prefs = saved(key + ":" + next);
          patch({ format: next, spacing: prefs.spacing, size: prefs.size, breaks: prefs.breaks });
        }}>
          <option value="epub">Read on a device (EPUB)</option>
          <option value="docx">Send to an editor (Word)</option>
          <option value="pdf" disabled={isPhoneApp || !window.print}>Print a proof (PDF)</option>
        </select></label>
        {(isPhoneApp || !window.print) && <p>Use a desktop browser to print a PDF.</p>}
        <div className="edition-grid">
          <label>Title<input value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Subtitle<input value={settings.subtitle} onChange={e => patch({ subtitle: e.target.value })} /></label>
          <label>Author or pen name<input value={settings.author} onChange={e => patch({ author: e.target.value })} /></label>
          <label>Language code<input value={settings.language} onChange={e => patch({ language: e.target.value })} /></label>
          {format === "epub" ? <>
            <label>Cover for this copy<input type="file" accept="image/png,image/jpeg" onChange={e => setCover(e.target.files?.[0])} /></label>
            {choices("depth", "Contents levels", [1,2,3,4,5,6])}
          </> : <>
            {choices("size", "Type size (pt)", [10,11,12,14,16])}
            {choices("spacing", "Line spacing", [1,1.5,2])}
            {pdf ? <>
              <label>Paper<select value={settings.paper} onChange={e => patch({ paper: e.target.value })}><option>A4</option><option>Letter</option></select></label>
              {choices("margin", "Margins (mm)", [10,15,20,25,30])}
            </> : <>
              <label><input type="checkbox" checked={settings.pages} onChange={e => patch({ pages: e.target.checked })} /> Page numbers</label>
              <label><input type="checkbox" checked={settings.indent} onChange={e => patch({ indent: e.target.checked })} /> First-line indents</label>
            </>}
            <label><input type="checkbox" checked={settings.breaks} onChange={e => patch({ breaks: e.target.checked })} /> Start chapters on new pages</label>
          </>}
        </div>
        {cover && format === "epub" && <button className="button" onClick={() => setCover(undefined)}>Remove {cover.name}</button>}
        <label>Text for links outside this copy<input value={settings.reference} onChange={e => patch({ reference: e.target.value })} /></label>
        <h3>Contents</h3>
        {book ? <label><input type="checkbox" checked={description} onChange={e => describe(e.target.checked)} /> Book description</label> :
          !!root.children.length && <label><input type="checkbox" checked={subpages} onChange={e => include(e.target.checked)} /> Include subpages ({root.children.length})</label>}
        {!!rows.length && <div className="edition-row">
          <span>{rows.filter(r => !r.excluded).length} of {rows.length} sections</span>
          <button className="button" onClick={() => setSkip(new Set())}>All</button>
          <button className="button" onClick={() => setSkip(new Set(rows.filter(r => !r.level).map(r => r.item.id)))}>None</button>
        </div>}
        {rows.map(({ item, title, level, excluded, research }) =>
          <label key={item.id} style={{ paddingLeft: Math.min(6, level) * 14 }}>
            <input type="checkbox" disabled={research || (excluded && !skip.has(item.id))} checked={!excluded} onChange={() => {
              const next = new Set(skip);
              if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
              setSkip(next);
            }} /> {title}{research ? " (research)" : item.props.role === "scene" ? " (scene break)" : ""}
          </label>)}
      </fieldset>}

    </div>
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions">
      {review && <button className="button" disabled={busy} onClick={() => show(undefined)}>Back</button>}
      <button className="button" disabled={busy} onClick={() => void run(false)}>{busy ? "Working..." : review ? "Refresh" : "Preview"}</button>
      {review && <button className="button button-primary" disabled={busy || (!!review.warnings.size && !accepted)} onClick={() => void run(true)}>{pdf ? "Open print dialog" : "Save " + format.toUpperCase()}</button>}
    </div>
  </Dialog>;
}
