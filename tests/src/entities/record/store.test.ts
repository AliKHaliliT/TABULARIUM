// The record door: an override wins while it satisfies the contract, a broken
// one is named for the page instead of rendered, and one that outlived a
// changed seed is served and named as stale. The way out is pinned as well: a
// file the panel writes says to the site what the record said here.

import frontMatter from "front-matter";
import { beforeEach, describe, expect, it } from "vitest";
import { installLocalStorageMock } from "@/shared/testing/localStorageMock";
import { ContentService, toMarkdownFile } from "@/entities/record/store";
import { loadInitialData, loadSettings, seedFingerprint } from "@/entities/record/seed";
import type { AnyContentItem, Book, ContentType } from "@/entities/record/model";

let store: Map<string, string>;

beforeEach(() => {
  store = installLocalStorageMock();
});

const noteFor = (key: string) => ContentService.savedCopies().find((note) => note.key === key);
const book: Book = { id: "x", type: "books", title: "Only me", author: "Nobody", status: "Read" };

describe("ContentService.getAll", () => {
  it("serves the seed and names nothing when localStorage is empty", () => {
    expect(ContentService.getAll("books")).toEqual(loadInitialData("books"));
    expect(noteFor("os_content_books")).toBeUndefined();
  });

  it("serves a valid override that matches its seed and names nothing", () => {
    store.set("os_content_books", JSON.stringify([book]));
    store.set("os_content_seed_books", seedFingerprint("books"));
    expect(ContentService.getAll("books")).toEqual([book]);
    expect(noteFor("os_content_books")).toBeUndefined();
  });

  it("keeps serving an override that outlived a changed seed, and names it stale", () => {
    store.set("os_content_books", JSON.stringify([book]));
    store.set("os_content_seed_books", "some-older-fingerprint");
    expect(ContentService.getAll("books")).toEqual([book]);
    expect(noteFor("os_content_books")).toEqual({ key: "os_content_books", type: "books", kind: "stale", reason: "" });
  });

  it("falls back to the seed and names the key refused when the override is corrupt JSON", () => {
    store.set("os_content_books", "{not json");
    expect(ContentService.getAll("books")).toEqual(loadInitialData("books"));
    expect(noteFor("os_content_books")).toEqual({
      key: "os_content_books",
      type: "books",
      kind: "refused",
      reason: expect.stringMatching(/\S/),
    });
  });

  it("names the key refused when the override is filed under the wrong collection", () => {
    store.set("os_content_books", JSON.stringify([{ id: "x", type: "projects" }]));
    expect(ContentService.getAll("books")).toEqual(loadInitialData("books"));
    expect(noteFor("os_content_books")?.kind).toBe("refused");
  });

  it("forgets a refusal once the key reads cleanly again", () => {
    store.set("os_content_books", "{not json");
    ContentService.getAll("books");
    store.set("os_content_books", JSON.stringify([book]));
    ContentService.getAll("books");
    expect(noteFor("os_content_books")).toBeUndefined();
  });

  it("clears a stale note when the collection is saved again", () => {
    store.set("os_content_books", JSON.stringify([book]));
    store.set("os_content_seed_books", "some-older-fingerprint");
    ContentService.getAll("books");
    ContentService.save("books", [book]);
    expect(noteFor("os_content_books")).toBeUndefined();
    expect(store.get("os_content_seed_books")).toBe(seedFingerprint("books"));
  });

  it("treats unreadable storage as holding nothing, naming no key", () => {
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: () => {
          throw new Error("storage is disabled in this browser");
        },
      },
      configurable: true,
      writable: true,
    });
    expect(ContentService.getAll("books")).toEqual(loadInitialData("books"));
    expect(noteFor("os_content_books")).toBeUndefined();
  });
});

describe("ContentService.holds", () => {
  it("is false while the seed is what a read gives, with no copy saved or with one refused", () => {
    expect(ContentService.holds("books")).toBe(false);
    store.set("os_content_books", "{not json");
    expect(ContentService.holds("books")).toBe(false);
    expect(ContentService.holds("settings")).toBe(false);
    store.set("os_settings", JSON.stringify({ id: "profile", type: "books" }));
    expect(ContentService.holds("settings")).toBe(false);
  });

  it("is true for a copy that reads, an emptied collection among them", () => {
    ContentService.save("books", []);
    expect(ContentService.holds("books")).toBe(true);
    ContentService.saveSettings(loadSettings());
    expect(ContentService.holds("settings")).toBe(true);
  });

  it("is true for a stale copy, and leaves it named", () => {
    store.set("os_content_books", JSON.stringify([book]));
    store.set("os_content_seed_books", "some-older-fingerprint");
    expect(ContentService.holds("books")).toBe(true);
    expect(noteFor("os_content_books")?.kind).toBe("stale");
  });
});

describe("ContentService settings", () => {
  it("serves the settings seed when localStorage is empty", () => {
    expect(ContentService.getSettings()).toEqual(loadSettings());
  });

  it("falls back to the settings seed and names the key refused when the profile breaks the contract", () => {
    store.set("os_settings", JSON.stringify({ id: "profile", type: "books" }));
    expect(ContentService.getSettings()).toEqual(loadSettings());
    expect(noteFor("os_settings")).toEqual({
      key: "os_settings",
      type: "settings",
      kind: "refused",
      reason: expect.stringMatching(/\S/),
    });
  });

  it("clears a refused profile's note when the profile is saved again", () => {
    store.set("os_settings", JSON.stringify({ id: "profile", type: "books" }));
    ContentService.getSettings();
    ContentService.saveSettings(loadSettings());
    expect(noteFor("os_settings")).toBeUndefined();
  });
});

// What the site's loader is handed: the fields its parser reads and the body under them.
const readFile = (file: string) => frontMatter<Record<string, unknown>>(file);
const writtenTitle = (title: unknown) => toMarkdownFile({ ...book, title } as unknown as AnyContentItem);

const RECORD_TYPES: ContentType[] = [
  "projects", "posts", "books", "media", "trips", "countries", "blog", "updates", "courses", "experience",
  "education", "awards", "publications", "speaking", "volunteering", "certificates", "references", "interests",
  "organizations",
];

describe("toMarkdownFile", () => {
  it.each([
    ["a colon and quotes in one title", 'The Lantern: A "Field" Guide'],
    ["a day", "2026-02-10"],
    ["a year", "2026"],
    ["a word the parser takes for a truth value", "true"],
    ["a word the parser takes for nothing", "null"],
    ["a number with an exponent", "1e3"],
    ["a comment mark after a space", "Issue #7 and issue #8"],
    ["a colon at the end", "Notes to self:"],
    ["a list mark", "- not a list"],
    ["an open bracket", "[draft] The Lantern"],
    ["a mark the parser reserves", "@harbor"],
    ["a single quote and a backslash", "It's C:\\harbor"],
    ["a space at each end", " padded "],
    ["a line that closes the frontmatter", "---"],
    ["three lines, the last one ended", "one\n\nthree\n"],
    ["two lines, the last one open", "one\ntwo"],
    ["two lines, the first one indented", "  one\ntwo"],
    ["a line break of the other kind", "one\r\ntwo"],
  ])("writes %s so that it reads back unchanged", (_, title) => {
    expect(readFile(writtenTitle(title)).attributes.title).toBe(title);
  });

  it("writes any character so that it reads back unchanged, wherever it stands", () => {
    const codes = [...Array(0x300).keys(), 0x2028, 0x2029, 0xfeff, 0xfffe, 0xffff, 0x1f600];
    const lost = codes.filter((code) => {
      const character = String.fromCodePoint(code);
      return [`${character}ab`, `a${character}b`, `ab${character}`].some(
        (title) => readFile(writtenTitle(title)).attributes.title !== title
      );
    });
    expect(lost).toEqual([]);
  });

  it("writes a list whose entries look like something else entry by entry", () => {
    const tags = ["C#", "yes", "2024", "key: value", "- dash", "plain words"];
    expect(readFile(toMarkdownFile({ ...book, tags })).attributes.tags).toEqual(tags);
  });

  it("keeps a number a number and a truth value a truth value", () => {
    const { attributes } = readFile(toMarkdownFile({ ...book, rating: 4.5, featured: true } as unknown as AnyContentItem));
    expect(attributes).toMatchObject({ rating: 4.5, featured: true });
  });

  it("lays a file out the way a person would, quoting only what needs it", () => {
    const item = {
      ...book, title: "Harbor Lights", link: "https://example.com/a?b=1#c", year: "2024", tags: ["C#", "2024"],
      skills: "Sea: ropes\n\nLand: maps\n", notes: "one\ntwo", body: "Read once.",
    };
    expect(toMarkdownFile(item as AnyContentItem)).toBe(`---
title: Harbor Lights
author: Nobody
status: Read
link: https://example.com/a?b=1#c
year: "2024"
tags:
  - C#
  - "2024"
skills: |
  Sea: ropes

  Land: maps
notes: |-
  one
  two
---

Read once.
`);
  });

  it("writes nothing for a field that holds nothing", () => {
    const { attributes } = readFile(toMarkdownFile({ ...book, tags: [], link: "" } as AnyContentItem));
    expect(Object.keys(attributes)).toEqual(["title", "author", "status"]);
  });

  it("writes a garden note's kind under the key the site reads it from", () => {
    const note = { id: "n", type: "posts", title: "A note", postType: "Evergreen" } as unknown as AnyContentItem;
    expect(readFile(toMarkdownFile(note)).attributes).toEqual({ title: "A note", type: "Evergreen" });
  });

  it.each([...RECORD_TYPES, "settings" as const])("writes every %s entry of the demo record without losing a field", (type) => {
    const items = type === "settings" ? [loadSettings()] : loadInitialData(type);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const { id, type: collection, body, postType, tags, ...fields } = item as unknown as Record<string, unknown>;
      const read = readFile(toMarkdownFile(item as AnyContentItem));
      const { type: kind, tags: readTags, ...attributes } = read.attributes;
      const set = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== ""));
      expect(attributes, `${String(collection)}/${String(id)}`).toEqual(set);
      expect(kind).toBe(postType);
      expect(readTags ?? []).toEqual(tags);
      expect(read.body.trimEnd()).toBe(String(body).trimEnd());
    }
  });
});
