// The two conversions behind the rich-text field. The record keeps Markdown and
// the editor works on HTML, so a text is converted as it opens and as it leaves.

import Showdown from "showdown";
import TurndownService from "turndown";

const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

const converter = new Showdown.Converter({
  noHeaderId: true,
  simplifiedAutoLink: true,
});

/** The HTML a Markdown text opens in the editor as. */
export const toEditorHtml = (markdown: string): string => (markdown ? converter.makeHtml(markdown) : "");

/**
 * The Markdown the record keeps of the editor's HTML.
 *
 * The editor's library writes every space as an entity no line can break at, so
 * each is read as the space it was. A non-breaking space somebody typed stands
 * in the HTML as itself and is kept.
 *
 * @param html - The editor's content, as it reports it.
 *
 * @returns The same text in Markdown.
 */
export const toMarkdown = (html: string): string => turndownService.turndown(html.replaceAll("&nbsp;", " "));
