# Writing and publishing plan

Let writers keep one draft in Notemax and make different copies for editors and readers. Start with prose, from a single essay to a novel or nonfiction book. Keep writing, preview and export available offline without an account.

## The writer's workflow

1. **Draft a note.** Keep Download and Ctrl+Shift+E for quick copies. Add Prepare export for writers who want control over the result. A short story should need no book setup.
2. **Build a book.** Let writers select existing notes, review their order and move them into a new book as chapters. Show the move before applying it. Keep page IDs, links and history. Support undo.
3. **Revise in context.** Use the existing Outline and Full text views. Add an optional synopsis and status to each chapter. Start with Draft, Revising and Ready. Show the included word count and an optional target. Keep these tools out of the prose.
4. **Prepare a copy.** Choose who will read it, review the contents and fix any warnings. Let writers jump to a problem and return without losing their choices.
5. **Save locally.** Remember settings per book and purpose. After an edit, the writer can rebuild the same edition without formatting it again. Keep community posting a separate action.

For example, a novelist keeps a map, a timeline and three chapters in one book. She marks the timeline as research. She sends chapter two to an editor as Word, then exports all three chapters and the map as an EPUB. The timeline stays private. The sample keeps its original chapter number.

## Prepare export

Use one screen with a contents list, a preview and a Save action. On phones, show these as steps. Start with three choices.

| Choice | Default output | What the writer can adjust |
| --- | --- | --- |
| Send to an editor | Word (.docx) | Double spacing, readable 12 pt type, first-line indents, page numbers and chapter breaks. Use editable paragraph and heading styles. |
| Read on a device | EPUB 3 (.epub) | Cover, byline, language and contents depth. Let readers change type size. Keep scenes together inside chapters. |
| Print a proof | PDF through Print | A4 or Letter, margins, type size, line spacing and chapter breaks. Show the system print preview for final pagination. |

Keep Markdown with attachments, HTML and plain text in Download. Add another format when a writer can name a destination these options cannot serve.

### Choose what goes in

- A note starts with its own text. Offer Include subpages with a count. A book starts with its chapters and subtopics in reading order.
- Give book pages a role. Front matter covers items like a dedication. Chapters form the main text. Back matter covers items like acknowledgments. Research stays out of reader and editor copies.
- Show the book description as a separate choice. Start with it off in Prepare export. A sales description may spoil the first chapter.
- Let writers choose the whole manuscript, selected chapters or a sample. Show included titles, word count and skipped sections before saving. Excluding a parent excludes its children.
- Preserve chapter labels, numbering and unnumbered pages. Keep subtopics under their chapter. Offer a scene break in place of a scene title. Keep working titles out of the contents when hidden.
- Keep revision status separate from inclusion. Marking a chapter Draft must never silently remove it. Keep synopses and progress data out of every reader copy.

### Check the result

Show the title, optional subtitle, byline or pen name, language and optional cover. Never fill the byline from account details without consent. Preview the opening, a chapter transition and any section the writer selects.

Block saving if the selection is empty or an included page is locked or unreadable. Offer to unlock it or explicitly exclude it. Never read excluded bodies. Check links against the included pages before resolving their titles. Flag links to private material and let the writer supply public text.

List missing pictures, failed board renders and unsupported blocks by section. Offer a fix or an explicit choice to continue with omissions. Check image descriptions and heading order. A late conversion failure must return to review before saving.

Use the same captured content for preview and output. If the draft changes, offer Refresh or Save reviewed copy. Recheck access before saving. Discard the preview if a page becomes locked. Cancelling print or save must leave the draft untouched.

## Build order

### 1. Ship a trustworthy EPUB

Start with Prepare export for one note or an existing book. Include selection, research exclusions, book details, warnings and a reading preview. Use the existing outline for ordering. Save book settings by page ID so renames and moves preserve choices. Keep sample selections temporary.

Extend [the export code](../apps/app/src/features/export/formats.ts) with a shared manuscript builder. Separate selection from body loading. Reuse [book reading order](../apps/app/src/features/books/reading.ts) and [local document access](../apps/app/src/features/export/content.ts). Keep quick downloads and community posts independent of temporary selections. Apply research exclusions to all book copies and posts. Keep full workspace backups complete.

Pass the byline and language to [the EPUB writer](../apps/app/src/features/export/epub.ts). Replace the flat contents list with nested links to sections. Give each edition a stable identifier across corrections. Package the cover and images locally.

Test with a single essay and a book containing an unnumbered prologue, two chapters, nested sections, a map and private research. Run EPUBCheck on both files. Open the book in two readers, change font size and follow every contents link. Inspect the unpacked file for private titles, text and assets. Repeat offline after renaming a chapter.

### 2. Make revision and editor handoff easy

Add the note selection and move flow, chapter status, synopsis, targets and scene breaks. Feed the same manuscript into [the Word writer](../apps/app/src/features/export/docx.ts). Verify styles, scene breaks, images and chapter navigation in Word and LibreOffice. Test a chapter sample and a full draft. Editing the exported file does not sync changes back into Notemax.

### 3. Improve paper proofs

Add print styles and paper settings to [the print path](../apps/app/src/features/export/save.ts). Test long headings, large images, orphaned lines, blank pages and cancellation on desktop and mobile. Label the action Open print dialog. Where PDF saving is unavailable, explain that before preview.

Treat paperback production as a separate release. Test fixed trim sizes, mirrored margins, binding space, embedded fonts and running headers against a chosen printer's requirements before promising print-ready files.

For each release, test keyboard navigation, a narrow phone screen, non-English text and a 100,000-word draft. Check that the last edit appears, progress stays visible and cancelling never changes source pages.
