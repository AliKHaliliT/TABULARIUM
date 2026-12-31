// The editor's draft readers, the shape a role's chosen kinds are saved in, and
// the draft a new entry starts from, which has to pass the door its collection
// is read back through.

import { beforeEach, describe, expect, it } from "vitest";
import { newItemDraft, storedKinds, strList } from "@/features/edit-record/editDraft";
import { ContentService, type AnyContentItem, type ContentType } from "@/entities/record";
import { installLocalStorageMock } from "@/shared/testing/localStorageMock";

describe("strList", () => {
  it("reads a field holding one word as a list of one", () => {
    expect(strList({ employmentType: "contract" }, "employmentType")).toEqual(["contract"]);
  });

  it("reads a list as it stands, dropping anything that is not a word", () => {
    expect(strList({ employmentType: ["contract", 3, "part-time"] }, "employmentType")).toEqual(["contract", "part-time"]);
  });

  it("reads a blank or missing field as no words", () => {
    expect(strList({ employmentType: "" }, "employmentType")).toEqual([]);
    expect(strList({}, "employmentType")).toEqual([]);
  });
});

describe("storedKinds", () => {
  it("drops the field when no kind is chosen, which the door would refuse as an empty list", () => {
    expect(storedKinds([])).toBeUndefined();
  });

  it("stores one kind as a word, the form every older entry uses", () => {
    expect(storedKinds(["part-time"])).toBe("part-time");
  });

  it("stores several kinds as a list", () => {
    expect(storedKinds(["contract", "part-time"])).toEqual(["contract", "part-time"]);
  });
});

const COLLECTIONS: Exclude<ContentType, "settings">[] = [
  "projects", "posts", "books", "media", "trips", "countries", "blog", "updates", "courses", "experience",
  "education", "awards", "publications", "speaking", "volunteering", "certificates", "references", "interests",
  "organizations",
];

describe("newItemDraft", () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it.each(COLLECTIONS)("starts a new entry of %s that its collection is still read with", (type) => {
    const others = ContentService.getAll(type);
    const added = { ...newItemDraft(type), title: "Just added" } as unknown as AnyContentItem;
    ContentService.save(type, [added, ...others]);
    // What storage gives back is JSON, which holds no field without a value.
    expect(ContentService.getAll(type)).toEqual(JSON.parse(JSON.stringify([added, ...others])));
    expect(ContentService.savedCopies()).toEqual([]);
  });
});
