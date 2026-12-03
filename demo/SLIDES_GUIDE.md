# Markdown slide decks

Share this GitHub link in an AI conversation. <https://github.com/mabrate/markdown-handout-maker/blob/main/demo/SLIDES_GUIDE.md>

Use this guide when an AI agent creates or revises presentations for The Markdown Handout Maker. Return one complete Markdown file and keep its images beside it or in a nearby images folder.

Separate slides with a line containing three dashes: `---`. Arrange content with `:::` blocks when needed. There are no slide layout types to select.

**Class objectives go in `:::footer`.** Follow this pattern whenever you write
or revise a classroom deck that includes a visible class objective. Keep the
slide body available for the opening task and instruction.
[Class objectives and slide footers](#class-objectives-and-slide-footers)

## Choosing and creating images

- **Prefer public-domain or CC0 images:** use relevant photographs, historical images, and scientific illustrations. Verify the status on each source page; record its link, creator, and rights statement in the slide's `:::notes`.
- **Choose visuals that teach:** show evidence, details, or comparisons. Vary compositions while keeping a coherent style. Skip decorative images that add little.
- **Create custom visuals purposefully:** specify the subject, teaching purpose, viewpoint, composition, and style. Use polished generated illustrations when useful; reserve SVG for diagrams, charts, and labeled relationships. Avoid rough placeholder drawings and repetitive generic scenes.
- **Check accuracy:** review details and labels. Identify generated illustrations in notes; do not present them as documentary evidence.
- **Deliver real assets:** save images in `images/` and use relative filenames. If search, download, or generation is unavailable, state that and put an image request or source link in notes. Never invent files or rights claims, or silently substitute crude SVGs.

## Layout rules for generated decks

- Default to **two columns whenever a slide combines an image with explanatory text**. Keep the title above the columns. Do not stack a long paragraph or bullet list above or below a full-width picture.
- Start with `:::columns widths=3/5,2/5`: concise text on the left, one image on the right. Use equal halves for a balanced image and short text; give a wide image more room when the text is very short. Portrait images generally need less width.
- Aim for 3–5 short bullets or roughly 35–60 body words per image-and-text slide. These are planning targets, not a guarantee of fit. Split dense material across slides and move teacher detail into `:::notes` rather than shrinking everything into one slide.
- Omit image dimensions initially. The app preserves the image proportions and fits it inside the remaining column space. A `width` parameter is a maximum, not permission to push content off the slide. Avoid fixed image heights unless a specific size is required.
- Use the **Two columns: text + image** template for a starter. For an existing simple slide with one image, right-click its thumbnail and choose **Create columns**. It chooses column proportions using text length, image aspect ratio, and estimated overflow, then writes ordinary `:::columns` Markdown. It preserves the title and teacher notes. It does not replace existing columns, backgrounds, or positioned text, and may still recommend splitting very long content.
- Review the preview and overflow warnings. Use real available image filenames; do not invent assets.

```md
# What does the evidence show?

:::columns widths=3/5,2/5
:::column
- Describe one visible feature.
- Connect it to the key idea.
- State the evidence for your explanation.

:::column
![Describe the actual lesson image](images/specimen.jpg)
:::
```

## Start a deck

Choose **File → New Slide Deck**, or create a `.md` file beginning with this YAML:

```markdown
---
type: slides
theme: classroom
aspect: 16:9
---

# Lesson title

A short introduction.

---

# Start here

- Observe carefully.
- Compare results.
- Explain your reasoning.

:::footer persist=true
**Objective:** Explain how evidence supports an idea.
:::

---

# Reflect

What changed your thinking today?
```

The opening YAML must be at the start of the file. Its opening and closing `---` lines are metadata boundaries; subsequent `---` lines separate slides. A separator inside a fenced code block or presenter notes remains literal content. Place separators outside columns and other content blocks, closing those blocks first.

Each slide can have a `#` title followed by ordinary Markdown content. Text, images, and tables flow down the slide. An image on its own fills the available area without changing its proportions. Add columns when text and an image should appear beside each other.

| YAML setting | Values |
| --- | --- |
| `type` | `slides` (required) |
| `theme` | `classroom`, `light`, `dark` |
| `aspect` | `16:9`, `4:3` |

Choose **Settings…** beside the Markdown heading or **File → Document settings…**
to set **Slide theme** and **Slide aspect ratio**. **Apply** updates the YAML and
preview in one undoable edit. Ordinary Markdown files without `type: slides`
open as handouts.

The **Classroom** theme uses **Trebuchet MS** for headings, body text, and list
numbers. **Light** and **Dark** use Arial. Positioned text inherits the theme's
font unless its `font=` property overrides it. Install Trebuchet MS on the
computer running the app to use it in preview and PDF; otherwise the system
substitutes another font. Editable PowerPoint exports request the same font,
which must also be available on the computer opening the presentation.

The same dialog includes optional **Lesson info**. Activity fields such as
audience, learning goals, and duration are nested under `lesson-info`. Add custom
lesson properties as needed. This YAML stays in the source. Display the
student-facing class objective with the footer block below.

## Class objectives and slide footers

Put the class objective in a top-level `:::footer` on the first slide where
students should see it, usually the **Start here** or bell-ringer slide. Put
`**Objective:**` and the objective on the same line. Keep the block outside
columns and presenter notes, and close it with `:::`. Add `persist=true` if
the objective should stay visible on later slides. The starter deck above
carries its objective onto the **Reflect** slide.

If a closing prompt should also appear in the footer, put `**Close:**` in a
second paragraph in the same block. Each paragraph or image occupies an
equal-width cell across the footer in source order. Use one footer block per slide.

```markdown
:::footer height=0.8 size=16 color=white background=navy persist=true
**Objective:** Explain how evidence supports an idea.

**Close:** Name one observation that supports your explanation.
:::
```

- Omit `persist=true` to show the footer on one slide. A previous persistent
  footer resumes on the following slide.
- When the class objective changes, write a new `:::footer persist=true` on
  the slide where the new objective starts.
- Use an empty `:::footer hidden=true` block, closed with `:::`, to hide the
  footer on one slide. Use `:::footer hidden=true persist=true` with the same
  closing marker to stop it on that slide and the following slides.

Footer paragraphs support bold, italic, inline code, and links. Images keep
their proportions. Flowing slide content reserves space above the footer by
default. `overlay=true` lets the footer overlay content. Check manually
positioned text for overlap. A custom footer replaces the automatic slide
number and appears in preview, presentation, PDF, and PowerPoint.

| Option | Values | Default |
| --- | --- | --- |
| `height` | Minimum height, 0.25–2 inches. The footer grows to fit text. | `0.65` |
| `size` | Text size, 8–48 points | `16` |
| `color` | Supported color name or six-digit hex such as `#175A80` | Theme muted text color |
| `background` | Supported color name or six-digit hex | Transparent |
| `padding` | Vertical padding, 0–0.5 inches | `0.12` |
| `gap` | Space between cells, 0–1 inches | `0.25` |
| `align` | `left`, `center`, or `right` for text and images within each cell | `left` |
| `persist`, `hidden`, `overlay` | `true` or `false` | `false` |

Write numeric values without units. Use **Insert → Slide Elements → Footer**
or **Slide → Footer** in the radial menu to add a footer or open the current
footer's settings. Selecting a visible footer in the preview also opens its
settings. **Continue on following slides** sets `persist=true`. Editing an
inherited footer changes the block on the slide where it started.

## Columns

Open a group with `:::columns`, start each column with `:::column`, and close the whole group with `:::`:

```markdown
# Compare the designs

:::columns
:::column
## Wide base

- Describe what happened.
- Identify supporting evidence.

:::column
## Narrow base

- Describe what happened.
- Identify supporting evidence.
:::

A short conclusion can follow the columns.
```

The example is one slide. A `:::column` marker starts a column; individual columns do not need closing markers. The final `:::` closes the entire group. Two to four columns work best. Columns can contain text, lists, small tables, images, or another content block.

Columns are equal width by default. Give one positive number or fraction per column to change the proportions:

```markdown
:::columns widths=1/3,2/3
:::column
A short explanation.

:::column
![Pond ecosystem](pond-example.svg)
:::
```

Use **Insert → Layout → Columns…** or **Layout → Columns…** in the radial menu
to insert columns. To lay out existing slide content, use **Create columns**
from the slide's context menu when available.

## List layouts

Use **Insert → Slide Elements → List Layout** to insert an editable six-item example.
Wrap one ordinary Markdown list in `:::list` to arrange its items as text blocks:

```markdown
# Investigate

:::list columns=3 number-color=#2563eb
1. **Observe** — Look closely at the example.
2. **Ask** — Write a question.
3. **Predict** — Explain what you expect.
4. **Test** — Try your idea.
5. **Record** — Capture your evidence.
6. **Reflect** — Explain what changed.
:::
```

Set only the **number of columns**. Items fill left to right, then continue on
the next row automatically. Columns have equal widths by default, and each row accommodates
its tallest item. For example, six items with `columns=3` make two rows; seven
items make three rows, with one item in the last row. Shorten the list or split
the slide if the content overflows.

| Property | Values | Default |
| --- | --- | --- |
| `columns` | `1` (vertical list), `2`, `3`, `4` | `1` |
| `widths` | One absolute width for every column, such as `2in`, or one per column, such as `2in,4in,2in` (`in`, `cm`, `mm`, `px`; bare numbers mean inches) | Automatic equal widths |
| `align` | `left`, `center`, `right`, applied to every column | `left` |
| `number-color` | A basic color name such as `orange`, `teal`, or `purple`, or hex such as `#2563eb` or `#F80` | Current theme's accent |
| `number-size` | `auto` or a font size in points, 8–144 | `auto` (twice the ordinary body text size) |
| `gap` | `small`, `medium`, `large` | `medium` |

Ordered lists display large colored numbers. With `columns=1`, each number sits
beside its item, aligned to the top. With two or more columns, each number sits
above its item's text. The number follows the text's left, center, or right
alignment. Numbering follows Markdown rules, including
a starting number other than 1. Unordered items have no bullet or number;
spacing and the grid layout separate them. They use the full column width with
no marker indentation. `number-color` and `number-size` apply only to ordered lists.
Wrapped lines and additional paragraphs align with the item text. Bold, italic,
links, and nested lists are supported; only top-level items create grid cells.

Set absolute column widths and align all the text and numbers together:

```markdown
:::list columns=3 widths=2in,4in,2in align=center
1. A short first item.
2. A longer explanation in the wider middle column.
3. A short final item.
:::
```

Widths are physical sizes: `2in,4in,2in` makes columns two, four, and two inches
wide. A single value is shared: `columns=3 widths=2in` gives three two-inch
columns, and that width is retained if you change the column count. Supply one
shared width or one per column, or clear the field to divide the available
space equally. Explicit widths are preserved; widths and gaps that exceed the
slide produce a warning. A narrower group follows `align` within the available
space. Set `align=center` to center the entire grid on the slide as well as the
text and numbers in every column. Inside another column, the grid centers in
that containing column. For ordered vertical lists,
alignment moves the number and text together as a group, with
the marker still beside the text and aligned at the top.

Use `columns=1` (or omit it) for a regular vertical list:

```markdown
:::list columns=1 number-color=orange number-size=48 gap=large
1. Gather your materials.
2. Build your first model.
3. Test and improve it.
:::
```

Use the **List type** setting to switch between **Ordered (numbers)** and
**Unordered**. It rewrites only the top-level Markdown markers and
adjusts continuation indentation to keep multi-paragraph items and nested lists
together. Switching to ordered starts numbering at 1. You can also edit the
markers directly: `1.`, `2.`, and so on for ordered lists, or `-` for unordered.
For multiple paragraphs in one item, indent continuation paragraphs beneath the
item text:

```markdown
:::list columns=2
1. **Observe carefully.**

   Record one detail and explain why it matters.

2. **Compare your findings.**

   Share evidence with a partner.
:::
```

Click an item or its number in the preview to highlight its source and show
**List type**, **List columns**, **Column widths**, **List alignment**,
**Number color**, **Number size (pt)**, and **List gap** settings.
Leave the color or size field blank to restore its default. Changes update the
Markdown and support Undo. List layouts also work inside columns and `:::fit`;
automatic fitting scales both numbers and text. Preview, presenting, and PDF use
the same layout. PowerPoint keeps the large numbers and item text as separate
editable objects so their sizes and colors are preserved. Nested lists retain
native PowerPoint bullets or numbering.

Images without an explicit float are centered within their containing column,
regardless of the text alignment. Use `.float-left` or `.float-right` on an image
to override that placement. New images inserted or dropped into a slide start
with `width=3in`, constrained by the column width and available height. Images
keep a visible size when a slide is crowded and show an overflow warning rather
than shrinking into a tiny thumbnail.

Blocks saved with the earlier `layout=` syntax still open. Editing their list
settings replaces it with `columns=`.

## Centered content

To center a headline above a list grid, click the heading in the preview and
choose **Heading alignment → Center**. This keeps the heading in the normal
layout and reserves its space, so the grid stays below it. Choose **Left** to
undo the alignment without moving the heading. Both changes update Markdown
and support Undo/Redo.

The editor uses `:::center` around the heading only. Close it before the list:

```markdown
:::center
# Investigate
:::

:::list columns=3 widths=2in align=center
1. Observe the example.
2. Record evidence.
3. Explain your idea.
:::
```

The headline keeps its theme font, size, and color. Headings centered this way
retain their space in preview, presentation, PDF, and editable PowerPoint.
**Position freely** creates an overlay and releases its former space in the
flowing layout; use **Heading alignment** when content should stay below it.

Use `:::center` to center a group horizontally:

```markdown
:::center
## Think before sharing

What evidence supports your explanation?
:::
```

Close every content block with `:::`. Blocks may be combined with ordinary paragraphs before or after them.

## Images and tables

Use real relative image filenames:

```markdown
![Pond ecosystem](images/pond.png)
```

Save the deck before pasting images into it. Pasted images are saved beside its Markdown file. Keep the deck and its images together when sharing. PowerPoint export supports PNG, JPEG, GIF, and SVG; convert WebP to PNG first. Export does not download website images. Do not invent image filenames. Avoid SVGs containing scripts or external resources.

Use small Markdown tables for data:

```markdown
| Design | Observation |
| --- | --- |
| Wide base | Record evidence |
| Narrow base | Record evidence |
```

Tables, text, and images export as editable PowerPoint objects. Bold, italic, web links, lists, and fenced code blocks are supported. Shift-click a preview link to open it in your browser (⌘-click also works on Mac).

Use Markdown and `:::` blocks rather than HTML/CSS. Handout directives such as questions, drawing spaces, and booklet settings are not presentation syntax. Separate slides with `---` and arrange content with `:::` blocks.

## Presenter notes

Notes belong to the current slide:

```markdown
:::notes
Give students two minutes to observe before discussing.
Teacher answer: look for both living and nonliving components.
:::
```

Notes are visible below the current slide preview and exported to PowerPoint's speaker notes. They stay out of the presentation display and slide PDFs. Close notes before starting the next slide.

## Preview and navigation

Only the current slide appears in the preview. Move the text cursor into another slide to preview it, click its thumbnail in the slide strip, or use **Previous slide** and **Next slide**. Click any non-player part of the slide, its outline entry, Previous slide, or Next slide, then use Right/Down arrow for the next slide and Left/Up arrow for the previous slide. The counter identifies the current slide and total slide count.

Drag a thumbnail to rearrange slides. A blue insertion line shows the destination; hold near either edge of the strip to scroll through a longer deck. The complete slide moves in the Markdown, including presenter notes, images, and other blocks. The moved slide stays selected. Undo/Redo works from the preview with Ctrl+Z / Ctrl+Shift+Z (⌘ on Mac). For keyboard reordering, focus a thumbnail and press Alt+Shift+Left or Alt+Shift+Right.

Thumbnails show the slide's layout and images. Videos use a static play symbol, and presenter notes stay private. The strip is hidden during presenting and in exported files.

Click a slide title, paragraph, bullet, image, table row, or code block in the preview to highlight its Markdown in the editor. The editor scrolls to reveal the selection and keeps a visible highlight while keyboard focus stays in the slide preview, so arrow keys still change slides. Previous/Next and slide thumbnails also reveal and highlight the destination slide's heading or first block. Click the code editor when you want the keyboard to edit Markdown. Player controls retain their own arrow-key behavior; click outside a video to resume slide navigation. Shift-click a link (⌘-click on Mac) opens it in your browser.

With focus in the slide preview, press **Tab** or **Shift+Tab** to select the next or previous element. The selection wraps within the current slide. Press **Esc**, then **Tab**, to leave the element loop.

Double-click editable text, a list item, or a table cell to edit it in the
preview. You can also select it and press **Enter**. **Esc** cancels the draft,
and committed edits update the Markdown and support Undo.

Hover in the gap between slide thumbnails or after the last thumbnail to
reveal **+**. Click the circle to insert a heading and paragraph there. Hover
over **+**, or focus it and press Down Arrow, for these editable Markdown
layouts.

- **Bell-ringer:** a class topic, opening question, agenda, and private teacher notes.
- **Fullscreen image with text:** a cropped background, dark overlay, and movable white title. Set the image filename in its background settings.
- **Two columns: text + image:** a title, three brief teaching points, and an image in a separate column. Replace `image.jpg` with a real lesson image.
- **Title slide:** a large, centered title and a separate subtitle. Both are independently movable and use the current theme's text color.

Right-click or Ctrl-click the slide preview to open the radial insert menu. Hover over **Text**, **Media**, **Layout**, **Thinking Maps**, or **Slide** for options. **Fit content** and **Footer** are in **Slide**. Press **Esc** or click outside to close the menu. Click **Present** beside **Next slide** to start the slideshow. The syntax guide is under **Help → Slide Syntax Guide**.

Right-click and Ctrl-click add content at the bottom of the current slide. To
insert after an element, hover over it and click the **+** beside it. You can
also select it and press **Insert**. In a column, the new content stays in
that column. Tables and list layouts stay together.

## Image backgrounds and positioned text

Use `:::background` for a full-slide image and `:::text` for text placed over it. These blocks are for slides. A background may appear anywhere in the slide's source; it is always behind the content. Text blocks are drawn above the normal flowing content, in source order.

```md
:::background position=center overlay=dark opacity=35
![Garden](garden.jpg)
:::

:::text x=10% y=65% width=80% size=54 color=white letter-spacing=1.5
**Garden Observations**
:::
```

A background block contains exactly one Markdown image. Use an image in the lesson folder, with the same relative filename rules as other slide images. The image fills the slide without stretching; extra edges are cropped. Omit the text block for an image-only slide. Background slides omit the automatic slide number.

Background options:

| Option | Values | Default |
| --- | --- | --- |
| `position` | `center`, `left`, `right`, `top`, `bottom`, `top-left`, `top-right`, `bottom-left`, `bottom-right` | `center` |
| `overlay` | `none`, `dark`, `light` | `none` |
| `opacity` | Overlay strength, 0–100 | 35 when an overlay is enabled |

`opacity=35` means a 35% dark or light overlay. The image itself stays opaque. Use one background per slide.

Text options:

| Option | Meaning | Default |
| --- | --- | --- |
| `x`, `y` | Top-left corner as percentages of the full slide, 0–100% | `10%`, `65%` |
| `width` | Text wrapping width, 1–100% of the full slide | `80%` |
| `size` | Font size in points, 8–144 | `54` |
| `letter-spacing` | Extra space between letters in points, from `-20` to `20`. Negative values tighten the text. | `0` |
| `color` | A basic color name such as `white`, `black`, `yellow`, or a hex color such as `#FFFFFF` | `white` |
| `align` | `left`, `center`, `right` | `left` |
| `font` | `Arial`, `TrebuchetMS`, `Calibri`, `Georgia`, `Verdana`, `CourierNew` | Current theme's font |

Text blocks support paragraphs, headings, lists, checklists, line breaks, bold, italic, code, and links. Headings inside a text block stay in that box and use its specified size. Lists remain native PowerPoint bullet or numbering paragraphs in a single text box. Put images, tables, and other layout blocks outside text blocks. Multiple text blocks can be positioned independently, with or without a background. Fonts must be available on the presentation computer; another font may be substituted there.

Use **Insert → Slide Elements → Background Image** or **Positioned Text** to insert these blocks. Replace the background's `image.jpg` placeholder with your image filename. Click positioned text in the preview to highlight its source and reveal **Move** and **Width** handles. Drag a handle to update the coordinates or width in Markdown. Escape cancels a drag; Undo reverses a completed change. Coordinates can also be edited directly in the source.

## Contextual settings

Click a background or text block in the preview, or place the editor cursor inside its Markdown block. A settings row appears above the slide:

- **Background:** image filename, crop position, overlay, opacity, and Remove background.
- **Text:** font size, letter spacing, color, font, alignment, left/top position, and wrapping width.
- **Image or QR code:** physical width, plus a proportional resize handle on the selected image.

Every change updates the Markdown, saves with the document, supports Undo, and carries through to PDF and PowerPoint. The settings row and resize handles stay out of presenting and exported documents. Click ordinary text, a heading, code, or a list and choose **Position freely** to convert it into a movable text block at its current position. A whole list moves together and retains native bullets. Positioned text overlays other content; flowing text can reflow after conversion, so review the arrangement.

## Shared handout elements

Use **Insert → Link to Heading…** (or **Link to Slide…** for slides) to choose a heading or
slide in this document. `[Practice](#practice)` jumps to the slide containing
`# Practice` or `## Practice`; click the link in preview or during presentation.
The jump remains a native slide link in PowerPoint export. Reordering slides
preserves links to unique headings. Renaming a heading changes its address;
repeated headings use `-2`, `-3`, and so on. `[Review](#slide-3)` instead targets
the third slide by position, including slides without a heading.

Right-click a thumbnail or slide preview background/text and choose **Duplicate
slide**. The copy follows the original and includes its notes and layout. The
image files are shared, and Undo removes the whole duplicate in one step.
Pasted images are saved into `images/` beside the deck's Markdown file.

Slides accept the same Markdown images, QR codes, lists, emphasis, links, and Markdown tables used in handouts. For example:

```md
![Garden](images/garden.jpg){.float-right width=3in}

[qr:https://example.com/lesson]{width=1.5in}

| Observation | Count |
| --- | ---: |
| Plants | 12 |

:::checklist
- Observe carefully
- Record evidence
:::
```

Image and QR widths accept `in`, `cm`, `mm`, `px`, and `%`. Percentages refer to the containing column or slide content area. Dragging a resize handle writes a width in inches, preserves the image's proportions, and retains attributes such as `.float-right`. The width setting can also be edited directly. Local QR codes are generated offline, with the same HTTP/HTTPS URL checks as handouts, and export as sharp vector images. They do not fetch the linked page.

Markdown tables export as native editable PowerPoint tables. Use **Insert → Text & Tables → Table** for the table builder; slides use Markdown tables rather than HTML. Table cells can be edited in the source after clicking the corresponding preview row.

`:::grid` / `:::cell` are supported as aliases for columns, including fractional `widths=` values. `cards` draws editable card borders. `:::checklist` uses checkbox bullets, including in movable text blocks.

Slides place right-floated images at the right edge of their containing area. For text beside an image, use columns; slide text does not wrap around the bottom of a picture as handout text does. Worksheet questions, answer spaces, booklet settings, arbitrary HTML/CSS, and handout page breaks remain handout-specific. Slide boundaries use `---`.

Backgrounds, overlays, and positioned text work in preview, presenting, PDF, and PowerPoint. PowerPoint keeps the cropped background image, overlay rectangle, and each text box as separate editable objects. Preview clicks still highlight the source. Out-of-bounds text produces an overflow warning; move it, change its width or size, or use **Shrink text to fit**. Automatic column creation is disabled for slides with manually positioned content.

## Thinking Maps

Use **Insert → Thinking Maps** or the **Thinking Maps** category in the radial insert menu.
Click a map in the preview, then choose its **Edit** button in the settings
bar above the slide. You can also double-click the map or select it and press Enter.

```markdown
:::thinking-map circle inner-diameter=1.5in outer-diameter=3in frame-width=5in frame-height=4in
topic: Stable structures
- Wide base
- Bracing
- Strong joints
frame: What did we learn from testing our models?
:::

:::thinking-map flow stages-per-row=3 stage-height=0.8in substep-height=0.5in
1. Sketch a design
2. Build the model
   - Cut the pieces
   - Join the pieces
:::row-break
3. [Test its stability](#slide-2)
:::
```

The Circle Map places a topic in the centre and ideas around it. The editor
lets you specify both circle diameters and the width and height of the Frame
of Reference. Use `in`, `cm`, `mm`, or `px`. The opening-line options shown
above do the same in Markdown. A frame dimension adds a frame and `frame:`
adds its text. Leave a dimension blank for automatic sizing.

In a Flow Map, numbered lines become connected stages. Indent substep bullets
with three spaces. They appear side by side with individual branches from
their parent stage. Large groups wrap within the stage's width. Leave a stage
or substep label blank to show an empty box.

- `stages-per-row` sets the maximum number of stage boxes per row. Use `:::row-break` before a stage to start its row early. The connector turns down and the next row runs in the opposite direction.
- `stage-height` and `substep-height` set minimum heights across the map. Use `in`, `cm`, `mm`, or `px`. Boxes grow to fit longer labels.

Set these options in the map editor or in Markdown. Omit them for automatic
sizing. Map labels and shapes stay editable in PowerPoint.

Use `[link text](https://example.com)` in any map label to open a website.
Use `[Next activity](#slide-2)` or a heading link to jump within the deck.
Map links are included in PDF and PowerPoint exports.

### Tree Maps

A Tree Map classifies a topic into categories. Use `topic:` followed by a
top-level bullet for each category. Add two more spaces of indentation per
level of detail. Leave a bullet empty to make a writing line.
A new blank Tree Map starts with three category columns and three writing
lines under each.

```markdown
:::thinking-map tree
topic: Materials
- Metals
  - Steel
  - Aluminum
- Polymers
  - Thermoplastics
    - Acrylic
- Ceramics
  - Porcelain
:::
```

Use **Add category** and **Add detail** in the editor. Click **+** beside a
detail to add another level. Category columns wrap when needed. Tree Map
text, connectors, and links carry through to editable PowerPoint export.

## Fix overflowing text

An overflow warning offers two actions for the current slide:

- **Shrink text to fit** automatically reduces text sizes as needed, down to 65% of their normal size. The title, body, and table text use the same scale; images retain their proportions and slide numbers keep their size. The warning remains if the content still cannot fit at that size.
- **Create columns** divides the body into two columns at a paragraph or list-item boundary. The title stays above the columns, and teacher notes stay private. This action is available when the body has at least two suitable parts and does not already have columns. Columns can still overflow; review the result and shorten or split the slide if needed.

Both actions update the editable Markdown and apply to the preview, presentation, PowerPoint, and PDF. Use Undo (Ctrl/Cmd+Z) to reverse a change. Fix incomplete blocks before using them.

Automatic fitting wraps all visible content on the slide in a `:::fit` block. Keep notes outside it. Remove the opening `:::fit` and its matching closing `:::` to restore normal text sizes.

```md
:::fit
# A crowded slide

- First observation
- Second observation
:::

:::notes
Private teacher reminders.
:::
```

Right-click a slide thumbnail or its preview background/text for **Duplicate slide**
or **Delete slide**. Deletion removes that slide’s complete content and presenter
notes, and supports Undo/Redo. Other slides and the document settings are kept.
Deleting the only slide leaves an empty slide ready for new content. **Create
columns** appears in this menu when the slide supports that layout change.

## Present

The separate **Present** icon (screen with a play symbol) hides the editor, app menus, and presentation controls. Only the slide is displayed, with letterboxing when the screen and slide proportions differ.

- Next slide: click/tap, Right/Down arrow, Space, or Page Down.
- Previous slide: Left/Up arrow, Page Up, Shift-click, or right-click.
- First/last slide: Home/End.
- Exit and restore the editor and menus: Escape.

There are no visible navigation menus or buttons during presentation. Presenter notes are not projected.

## Save and export

- **Save** saves the editable Markdown source.
- **File → Export PowerPoint…** exports the entire deck, including editable objects and speaker notes. Ordinary lists become editable text boxes with native bullets or numbering, including nested items. Lists in separate columns remain separate text boxes. `:::list` layouts export their large numbers and item text as separate editable objects. PowerPoint edits do not sync back into Markdown.
- **File → Export PDF…** and printing include every slide, one per page at the deck's aspect ratio, even though the preview displays only the current slide.
- The guide's **Copy entire guide** and **Save as…** actions let you share these instructions with an AI agent.

Review overflow and image warnings before exporting. Split crowded content into additional slides. Font rendering can differ between computers, so check the deck on the computer you will use for teaching.

## AI quality check

- Include the required YAML and separate slides with `---`.
- Use a clear `#` title on each slide where appropriate.
- Preserve the requested slide count, purpose, and student reading level.
- Check that visible class objectives are in `:::footer` and that the correct objective appears on each intended slide.
- Use `:::columns` for side-by-side content; close every content block.
- Keep text brief and tables small enough to read on a projector.
- Put teacher reminders and answers in `:::notes`, not on the visible slide.
- Use real image filenames and descriptive alt text.
- Prefer verified public-domain/CC0 images; use purposeful, accurate custom visuals when needed, and record sources or generation details in notes.
- Do not add custom HTML, CSS, layout attributes, animations, or invented image files.

## Embedded videos

Use **Media → YouTube Video** in the radial insert menu. Choose the player,
clickable URL, and QR code in the dialog, or change them in the settings for the
selected video. **QR placement** puts the code below, to the left, or to the
right of the player. Local videos use **Local Video**. Both store their settings on
one Markdown line:

```md
# Observe the garden

[youtube:https://www.youtube.com/watch?v=M7lc1UVf-VE]{start=30 width=6in qr=true qr-placement=right}

---
# Our field recording

[video:media/garden-tour.mp4]{width=8in}
```

Both blocks work in columns. Drag the resize handle or enter **Video width** in the selected video’s settings. Width accepts `in`, `cm`, `mm`, `px`, or `%`. Leaving it blank fits the video to the available space, including the URL and QR code if enabled. Players use a 16:9 area. `start` is an optional YouTube start time in whole seconds. Watch, share, Shorts, embed URLs, and bare YouTube IDs are accepted.

YouTube loads only after **Load YouTube video** is clicked and requires internet access and permission from the video owner to embed it. Local videos use ordinary playback controls and work offline. Keep local videos inside the open lesson folder, referenced relative to the Markdown file. The file-browser video preview includes **Insert video**. MP4 is recommended; other recognized formats (M4V, WebM, OGV/OGG, MOV) depend on platform and codec support.

Playback controls work during presenting without advancing the slide. Switching slides or leaving presentation stops the previous player. Click outside the player, or focus the slide, to resume slide navigation; Escape exits presentation.

PDF and print output show video reference cards. PowerPoint exports include local video files as embedded media (up to 200 MB per file) and YouTube as online video objects. PowerPoint playback depends on the version, platform, codecs, and—in YouTube's case—network access. The local video is included in the PPTX, so the exported file does not need the original video alongside it. Actual playback should be checked in the PowerPoint installation used for class.

## How image sizes are chosen

The app reads each image's actual dimensions and preserves its aspect ratio. A flowing image fits both its column width and the height left after reserving space for following content. Images with a `width` parameter use it as a maximum and can shrink further to fit the available height. QR codes keep their square sizing rules. Explicit image heights remain manual constraints and can still cause overflow. Background images continue to cover the whole slide and crop excess edges. Preview and PowerPoint share the same geometry.

The right-click **Create columns** action is an explicit, undoable edit. It appears only for compatible slides and can also split suitable text into columns. It tries several two-column proportions and prefers arrangements that fit the estimated text and image dimensions. It does not silently rearrange your source while you type, and cannot judge the educational importance or visual detail of an image. If text alone exceeds the slide, split it across slides.
