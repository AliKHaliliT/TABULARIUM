// Pins what a text goes through in the rich-text field: the editor's library
// reports every space as a non-breaking one, and none of those may reach the
// record, where a paragraph of them would run off the page as one line.

import { describe, expect, it } from "vitest";
import { toEditorHtml, toMarkdown } from "@/shared/ui/richText";

const NO_BREAK = "\u00a0";

describe("toMarkdown", () => {
  it("writes the editor's spaces as spaces a line can break at", () => {
    const html = "<p>Rice&nbsp;grains,&nbsp;<strong>five&nbsp;kinds</strong>&nbsp;of&nbsp;them.</p>";
    expect(toMarkdown(html)).toBe("Rice grains, **five kinds** of them.");
  });

  it("keeps a non-breaking space somebody typed", () => {
    expect(toMarkdown(`<p>16${NO_BREAK}MP&nbsp;photos</p>`)).toBe(`16${NO_BREAK}MP photos`);
  });

  it("keeps the formatting the toolbar offers", () => {
    const html = '<h2>Log</h2><p><em>One</em>&nbsp;and&nbsp;<a href="https://example.com">two</a></p><ul><li>three</li></ul>';
    expect(toMarkdown(html)).toBe("## Log\n\n_One_ and [two](https://example.com)\n\n*   three");
  });
});

describe("toEditorHtml", () => {
  it("opens a Markdown text as HTML and an empty one as nothing", () => {
    expect(toEditorHtml("## Log\n\n**One** two")).toBe("<h2>Log</h2>\n<p><strong>One</strong> two</p>");
    expect(toEditorHtml("")).toBe("");
  });
});
