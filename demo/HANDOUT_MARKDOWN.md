Create or revise a printable classroom handout in Markdown for this workspace's Markdown Handout Maker app.

Share this GitHub link in an AI conversation. <https://github.com/mabrate/markdown-handout-maker/blob/main/demo/HANDOUT_MARKDOWN.md>

File and output conventions:
- Editable handouts and their nearby images belong in content/handouts/.
- Generated HTML and PDF files belong in exports/handouts/.
- Return Markdown, not HTML or PDF, unless I explicitly request another format.
- I may target a standard single-page handout, a multi-page packet, an individual half-letter handout, two duplicate half-sheets on one letter sheet, or a booklet imposed on 8.5x11 or 11x17 paper.
- Choose print layout in the app, or set it with the optional `layout` YAML setting below. Write to the requested target: keep half-sheets especially compact, use intentional page breaks for packets, and organize booklet pages in normal reading order because the tool performs imposition automatically. The 8.5x11 booklet has 5.5x8.5 pages; print its landscape sheets double sided, flipping on the short edge.

For a printable handout, write any visible learning objective as ordinary
Markdown. For a classroom deck with `type: slides`, put the class objective
in a `:::footer` block. [Slide Syntax Guide](SLIDES_GUIDE.md#class-objectives-and-slide-footers)

## Editing and inserting in the preview

Click an element in the preview to select its source. Double-click editable
text, a list item, or a table cell to edit it in the preview, or select it
and press **Enter**. Use **Esc** to cancel a draft. Committed changes update
the Markdown and support Undo.

Right-click or Ctrl-click a preview block to open the radial insert menu
and add content after that block. With the preview focused, **Shift+F10**
opens the menu from the keyboard. To turn text already in the Markdown
editor into a list, table, questions, columns, or cards, select the text
and choose **Edit → Convert Selection…**.

## YAML front matter

An optional YAML block at the first line of a handout controls its layout and can
store activity information. It is removed from the preview, printout, and PDF.
Use **Settings…** beside the Markdown heading or **File → Document settings…**
to edit these values:

```md
---
layout: letter
lesson-info:
  title: Exploring food webs
  audience: Grade 7 science
  learning-goals:
    - Describe relationships within a food web.
  duration-minutes: 25
---
```

| Parameter | Values and behavior |
| --- | --- |
| `layout` | `letter`, `letter-landscape`, `a4`, `half-portrait`, `half-landscape`, `half-duplicate-portrait`, `half-duplicate-landscape`, `booklet-letter`, or `booklet`. Selects the page layout. |
| `lesson-info` | Optional nested activity information. Suggested keys: `title`, `audience`, `assignment`, `learning-goals`, `success-criteria`, `prior-knowledge`, `duration-minutes`, and `scaffolding`. Custom properties are allowed inside this mapping. |

Add only the lesson fields you need. Learning goals, success criteria, prior
knowledge, and scaffolding can be lists. Custom fields can hold text, lists,
numbers, yes/no values, or nested YAML. Lesson info describes the activity; it
does not create visible headings or content in the handout. Applying settings
updates the Markdown and supports Undo; save the document normally afterward.

In addition to basic Markdown, The Markdown Handout Maker supports:

- Blank writing lines:
  {{lines:N}}
- Begin the first answer line after the question and extend it to the right margin:
  Question text {{lines:N:inline}}
- Blank drawing or working space measured in answer-line heights:
  {{space:N}}
- Rounded outlined drawing space:
  {{space:N:box}}
- Rounded dot-grid drawing space:
  {{space:N:dots}}
- Manual line breaks or small layout adjustments:
  <br> or <br><br>
- Explicit printed page break:
  :::pagebreak

Checklist block:

:::checklist
- Bring a notebook
- Record your observations
- Explain your evidence
:::

Each Markdown list item becomes a printed empty checkbox. Keep the checklist
items inside the block; the block is available from **Insert → Text & Tables →
Checklist**. A regular unordered list remains a regular bulleted list.

Wrap several paragraphs around a left- or right-floating image:

:::wrap
![Descriptive alternative text](images/image-file.png){.float-right width=2in}

The first paragraph begins beside the image.

Later paragraphs continue wrapping until they pass the image.
:::

Use .float-left for a left image. Image widths may use in, cm, mm, px, or %.

QR codes can float inside the same wrap block:

```md
:::wrap
[qr:https://example.com]{.float-right width=1.25in}

Text wraps beside the QR code. Use `.float-left` to place it on the other side.
:::
```

Create a one-to-four-column grid:

:::grid columns=2
:::cell
First column
:::cell
Second column
:::

Add rounded outlined cards with:

:::grid columns=2 cards
:::cell
First card
:::cell
Second card
:::

Use proportional columns with `widths=`. Widths are comma-separated fractions:

:::grid widths=1/3,2/3
:::cell
Narrow column
:::cell
Wide column
:::

Supported examples include `1/2,1/2`, `1/3,2/3`, `1/4,3/4`, and
`1/4,1/4,1/2`. Other `:::` blocks, including questions, answer blocks,
image wraps, and nested grids, may be placed inside a cell.

Tables and worksheet tables:

- Use a normal Markdown table for compact reference or response tables. Column
  alignment follows standard Markdown markers such as `:---`, `:---:`, and
  `---:`.
- Insert a worksheet table from **Insert → Text & Tables → Table…**. Choose
  Markdown for an editable Markdown table or HTML for fixed proportional
  columns. Generated body cells are intentionally blank and print with extra
  handwriting space.
- For HTML worksheet tables, use `<table class="worksheet-table">` and blank
  `<td></td>` body cells when you need fixed column widths and writing room.

Custom styling:

Add a `<style>` block when a handout needs a small, document-specific visual
adjustment. Styles are kept with the handout and apply to the printed preview;
scope selectors to `.handout-page` so they do not affect the editor UI.

```html
<style>
.handout-page h1 { color: #215b75; }
.handout-page .notice { border: 1px solid #215b75; padding: .1in; }
</style>
```

The **Insert → Advanced → Style Block** command inserts a starter block.

Authoring constraints:
- Keep questions and their answer areas together when practical.
- Use {{lines:N}} for written responses and {{space:N...}} for drawing or calculations.
- Keep each :::wrap section short enough to fit on one page.
- Use concise headings and predictable instructional language.
- Use supported Markdown blocks for layout, HTML worksheet tables when you need fixed column widths, and scoped `<style>` blocks for document-specific styles. HTML comments (`<!-- ... -->`) are removed from the rendered output.
- Avoid presenting questions in a grid layout. Use tables for that if the aim is to save space. There is not enough writing space for questions in a grid layout.
- Multiple consecutive spaces are preserved: runs of two or more spaces in the source are converted to non-breaking spaces so you can add extra spacing in a controlled way.
Both handouts and slides accept `:::grid` / `:::cell` and the equivalent
`:::columns` / `:::column` syntax, including fractional `widths=` values.
The Insert menu uses the same Markdown for shared blocks in either format.
Worksheet questions and answer spaces are handout-only. Backgrounds, positioned
text, presenter notes, and `:::footer` are slide-only. Inapplicable Insert
commands are grayed out.

- Grid / column closing guidance: use `:::grid` with `:::cell` markers to separate cells and a single closing `:::` to end the grid. Do not rely on using a lone `:::` to "close" a cell — that is ambiguous. If you accidentally use `:::` to close a cell and then immediately write another `:::`, the parser will accept the double `:::` sequence (both are consumed), but the recommended, unambiguous pattern is shown below:

  :::grid columns=2
  :::cell
  First column content
  :::cell
  Second column content
  :::

If you prefer to terminate a cell, start the next cell with `:::cell` rather than closing the previous one with `:::`.

Question and answer-key syntax (teacher features)

- Multiple-choice questions can be authored with `:::question` blocks. Mark correct options with a trailing `*`; the student view labels choices with capital letters and the editor includes a "Show answers" toggle to reveal teacher-only highlights.

  :::question id=Q1 type=mc points=1
  Which gas do plants take in?
  - (A) O2
  - (B) CO2 *
  - (C) N2
  - (D) H2O
  :::

- The `id=` is optional. Use `type=mc` for multiple choice, `type=true-false` for true or false, and `type=short` for written responses.
- Use **View → Toggle Answers** to highlight the correct choice(s) in the preview. Correct markers (`*`) are stripped from the student-facing export.
- Short-answer questions use `type=short`. Provide the teacher answer inside an `:::answer` sub-block inside the `:::question` block. When "Show answers" is enabled the teacher answer is revealed in a handwritten font; otherwise a short answer area (a few lines) is shown for students.

  :::question id=Q3 type=short points=2
  What is the main source of energy for most ecosystems?
  :::answer
  Sunlight
  :::

- Use relative image filenames and keep those images with the Markdown file.
- Create a locally generated, print-sharp QR code by putting a complete web URL on its own line: `[qr:https://example.com]`.
- Set a QR code's printed width with the same attribute style as images: `[qr:https://example.com]{width=1.25in}`.

Scoring and rubrics

- Add `points=N` to a `:::question` block to include it in the document total.
- Use `{{total-points}}` to display the total points and `{{grade}}` to display a student grade box such as `____ / 10`.
- Rubrics generated by The Markdown Handout Maker are editable Markdown tables. Use one row per criterion with this pattern: `Criterion | Exceeds description | Meets description | Beginning description`.

## Embedded videos

Use **Insert → YouTube Video** or **Insert → Local Video**, or find them under
**Media** in the radial menu. Keep local videos in the lesson folder and
reference them by a relative path. Select a video in the preview to edit its
settings.

```markdown
[youtube:https://www.youtube.com/watch?v=M7lc1UVf-VE]{start=30 width=4in qr=true qr-placement=right}

[video:media/garden-tour.mp4]{width=4in}
```

YouTube options include a start time in seconds, `embed=false` to hide the
player, and `link=false` to hide the clickable URL. With `qr=true`, use
`qr-placement=below`, `qr-placement=left`, or `qr-placement=right`.
Print and PDF output use reference cards for enabled players and include
enabled URLs and QR codes.

## Thinking Maps

Use **Insert → Thinking Maps** or the **Thinking Maps** category in the radial insert menu.
Click a map in the preview, then choose its **Edit** button in the settings
bar above it. You can also double-click the map or select it and press Enter.
The map is saved as Markdown and works in handouts and slides.

```markdown
:::thinking-map circle inner-diameter=1.5in outer-diameter=3in frame-width=5in frame-height=4in
topic: [Stable structures](https://example.com/structures)
- Wide base
- Bracing
- Strong joints
frame: What did we learn from testing our models?
:::
```

The topic appears in the centre circle and the bullets go in the outer
circle. The optional `frame:` adds a Frame of Reference. Set **Inner diameter**,
**Outer diameter**, **Frame width**, and **Frame height** in the editor, or use
the opening-line options shown above. Use `in`, `cm`, `mm`, or `px`.
Specifying a frame dimension in Markdown adds the frame. Leave a dimension
blank for automatic sizing. Leave the topic, ideas, or frame text blank
to give students writing space.

Use Markdown links in any map label, including Flow Map stages and substeps.
Click `[Read the guide](https://example.com/guide)` in preview or presentation
to open a website, or use `[Go to practice](#practice)` to jump to a heading.

```markdown
:::thinking-map flow stages-per-row=3 stage-height=0.8in substep-height=0.5in
1. Sketch a design
2. Build the model
   - Cut the pieces
   - Join the pieces
:::row-break
3. Test its stability
:::
```

Numbered lines become stage boxes in order. Indent substeps with three
spaces. They appear side by side below their parent stage, with a branch
to each box. Large groups wrap within the stage's width. A bare stage marker
such as `2.` or an empty substep bullet creates an empty box.

- **Stages per row** (`stages-per-row`) sets how many stages fit before the arrow wraps to the next row.
- **Start on a new row** (`:::row-break` before a stage) forces an earlier wrap. The arrow continues down to the next stage and the direction alternates between rows.
- **Stage box height** and **Substep box height** (`stage-height` and `substep-height`) set minimum heights for the whole map. Use `in`, `cm`, `mm`, or `px`. Boxes grow to fit longer labels.

Leave layout options blank in the editor or omit them in Markdown for automatic sizing. Close each map with `:::`.

### Tree Maps

Use a Tree Map to classify a topic. Top-level bullets become category
headings. Indented bullets become details or subcategories. An empty
bullet leaves a writing line for students. A new blank Tree Map starts with
three category columns and three writing lines under each.

```markdown
:::thinking-map tree
topic: Materials
- Metals
  - Steel
  - Aluminum
- Polymers
  - Thermoplastics
    - Acrylic
  -
- Ceramics
  - Porcelain
:::
```

In the editor, use **Add category** and **Add detail**. The **+** beside a
detail lets you give it details of its own. Category columns wrap into
another row when they need more room. Markdown links work in the topic,
categories, and details.

## Personal Preference

### Name line at the top

Start each handout with this (before the level 1 heading):
**Name:** ________________________________  **Class:** __________  **Date:** __________

### Checklists

Prefer the `:::checklist` block described above. It produces consistent printed
checkboxes and is easier to edit than manually typed symbols.


My handout request follows:
