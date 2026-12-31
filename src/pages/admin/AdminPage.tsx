import { useState } from "react";
import { Plus, Edit2, Trash2, Download } from "lucide-react";
import { AdminTabs } from "./AdminTabs";
import type { AdminTab } from "@/features/edit-record";
import { SettingsTab } from "./SettingsTab";
import { ProfileTab, SkillsTab } from "@/features/edit-settings";
import { AppearanceTab } from "@/features/appearance";
import { LostSection, TYPE_DIRS, isLost } from "@/features/publish";
import { EditModal, EditDraft, newItemDraft } from "@/features/edit-record";
import { ConfirmDialog } from "@/shared/ui";
import { ContentService, useContent, AnyContentItem, ContentType } from "@/entities/record";

// AdminTab maps 1:1 to ContentType except "settings" and "appearance",
// which are handled separately (settings = single object; appearance =
// palette editor). The resume builder is the sister app EPITOMA.
const TAB_TO_CONTENT_TYPE: Record<
  Exclude<AdminTab, "settings" | "profile" | "skills" | "appearance">,
  ContentType
> =
  {
    experience:   "experience",
    education:    "education",
    awards:       "awards",
    publications: "publications",
    speaking:     "speaking",
    volunteering: "volunteering",
    certificates:  "certificates",
    references:    "references",
    interests:     "interests",
    organizations: "organizations",
    projects:      "projects",
    books:        "books",
    media:        "media",
    courses:      "courses",
    trips:        "trips",
    countries:    "countries",
    posts:        "posts",
    blog:         "blog",
    updates:      "updates",
  };

/** What each tab edits, by its folder or its file under src/content. */
const TAB_TO_SECTION: Record<Exclude<AdminTab, "settings">, string> = {
  ...TYPE_DIRS,
  profile: "settings/profile.md",
  skills: "settings/profile.md",
  appearance: "settings/palette.json",
};

// A list row's subtitle is the first of these fields that holds a value.
const SUBTITLE_FIELDS = [
  "organization",
  "role",
  "author",
  "creator",
  "provider",
  "country",
  "excerpt",
  "desc",
  "updateType",
  "venue",
  "event",
  "relationship",
  "issuer",
];

// Reads the fields as a chain of || would, so when none holds a value the
// last field's own value comes back.
const firstValue = (item: Record<string, unknown>, fields: string[]): unknown =>
  fields.reduce<unknown>((found, field) => found || item[field], undefined);

/** TABULARIUM's pixel mark: VITA's 3×2 mosaic read as a records hall, with a
 *  lintel laid across the top so the six cells become columns (matches
 *  favicon.svg). */
const BrandMark = () => (
  <svg viewBox="0 0 32 32" className="h-9 w-9 text-ink" aria-hidden="true">
    <rect x="2.5" y="3" width="27" height="3.75" fill="currentColor" />
    <rect x="2.5" y="9.5" width="7.5" height="7.5" fill="currentColor" />
    <rect x="12.25" y="9.5" width="7.5" height="7.5" fill="#ff6b2e" />
    <rect x="22" y="9.5" width="7.5" height="7.5" fill="currentColor" />
    <rect x="2.5" y="19" width="7.5" height="7.5" fill="currentColor" />
    <rect x="12.25" y="19" width="7.5" height="7.5" fill="currentColor" />
    <rect x="22" y="19" width="7.5" height="7.5" fill="#7fb5c9" />
  </svg>
);

/** The panel: a tab strip over the record's ledgers and the settings surfaces. */
export const Admin = () => {
  const [activeTab, setActiveTab] = useState<AdminTab>("settings");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AnyContentItem | EditDraft | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | number | null>(null);

  const {
    projects,
    posts,
    books,
    media,
    trips,
    countries,
    blog,
    updates,
    courses,
    experience,
    education,
    awards,
    publications,
    speaking,
    volunteering,
    certificates,
    references,
    interests,
    organizations,
    deleteItem,
    updateContent,
  } = useContent();

  const getItems = () => {
    const itemsByTab: Partial<Record<AdminTab, AnyContentItem[]>> = {
      experience,
      education,
      awards,
      publications,
      speaking,
      volunteering,
      certificates,
      references,
      interests,
      organizations,
      projects,
      posts,
      books,
      media,
      trips,
      countries,
      blog,
      updates,
      courses,
    };
    return itemsByTab[activeTab] ?? [];
  };

  const handleSaveItem = (updatedItem: AnyContentItem) => {
    if (activeTab === "settings" || activeTab === "profile" || activeTab === "skills" || activeTab === "appearance") return;
    const contentType = TAB_TO_CONTENT_TYPE[activeTab as Exclude<AdminTab, "settings" | "profile" | "skills" | "appearance">];
    const currentItems = getItems();
    const index = currentItems.findIndex(
      (i) => String(i.id) === String(updatedItem.id)
    );
    const newItems =
      index >= 0
        ? currentItems.map((item, i) => (i === index ? updatedItem : item))
        : [updatedItem, ...currentItems];
    updateContent(contentType, newItems as AnyContentItem[]);
  };

  const handleDelete = (id: string | number) => {
    if (activeTab === "settings" || activeTab === "profile" || activeTab === "skills" || activeTab === "appearance") return;
    setPendingDelete(id);
  };

  const confirmDelete = () => {
    if (pendingDelete == null || activeTab === "settings" || activeTab === "profile" || activeTab === "skills" || activeTab === "appearance") return;
    const contentType = TAB_TO_CONTENT_TYPE[activeTab as Exclude<AdminTab, "settings" | "profile" | "skills" | "appearance">];
    deleteItem(contentType, pendingDelete);
    setPendingDelete(null);
  };

  // Items span every content type, so read fields loosely for display.
  const getDisplayData = (source: AnyContentItem) => {
    const item = source as unknown as Record<string, unknown>;
    return {
      id: source.id,
      title: (item.title || item.city || item.name || "Untitled") as string,
      subtitle: firstValue(item, SUBTITLE_FIELDS) as string | undefined,
      image: (item.image || item.cover) as string | undefined,
      badge: (item.status ||
        item.postType ||
        item.updateType ||
        (item.visited ? "Visited" : undefined)) as string | undefined,
    };
  };

  const items = getItems();

  return (
    <div className="space-y-8 pb-12">

      <div>
        <div className="flex items-center gap-3 mb-2">
          <BrandMark />
          <h1 className="text-3xl font-bold tracking-[0.06em] text-ink">
            TABULARIUM
          </h1>
        </div>
        <p className="text-muted ml-12">
          The admin panel: every ledger of the record, in one place
        </p>
      </div>

      <AdminTabs activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === "settings" ? (
        <SettingsTab />
      ) : isLost(TAB_TO_SECTION[activeTab]) ? (
        <LostSection section={TAB_TO_SECTION[activeTab]} />
      ) : activeTab === "profile" ? (
        <ProfileTab />
      ) : activeTab === "skills" ? (
        <SkillsTab />
      ) : activeTab === "appearance" ? (
        <AppearanceTab />
      ) : (
        <div className="bg-card border border-line rounded-2xl p-6">
          <div className="flex justify-between items-center mb-6">
            <p className="text-sm text-muted">
              {items.length} {items.length === 1 ? "item" : "items"}
            </p>
            <button
              onClick={() => {
                setEditingItem(newItemDraft(activeTab));
                setIsNewItem(true);
                setIsModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-ink text-surface rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <Plus size={16} /> Add New
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item) => {
              const d = getDisplayData(item);
              return (
                <div
                  key={d.id}
                  className="flex items-center gap-4 p-4 border border-line rounded-xl hover:bg-surface/60 transition-colors"
                >
                  <div className="w-14 h-10 rounded-lg bg-surface overflow-hidden flex-shrink-0">
                    {d.image ? (
                      <img
                        src={d.image}
                        alt={d.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted text-xs">
                        -
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <h3 className="font-semibold text-ink truncate text-sm">
                        {d.title}
                      </h3>
                      {d.badge && (
                        <span className="px-2 py-0.5 text-[10px] font-medium bg-surface text-muted rounded-full whitespace-nowrap">
                          {d.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted truncate">
                      {d.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => ContentService.downloadMarkdown(item)}
                      className="p-2 text-muted hover:text-signal hover:bg-field/10 rounded-lg transition-colors"
                      title="Download as Markdown"
                    >
                      <Download size={15} />
                    </button>
                    <button
                      onClick={() => {
                        setEditingItem(item);
                        setIsNewItem(false);
                        setIsModalOpen(true);
                      }}
                      className="p-2 text-muted hover:text-signal hover:bg-field/10 rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="p-2 text-muted hover:text-danger hover:bg-danger dark:hover:bg-danger/20 rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
            {items.length === 0 && (
              <div className="text-center py-16 text-muted">
                <p className="text-4xl mb-4">📭</p>
                <p className="font-medium">No items yet.</p>
                <p className="text-sm mt-1">Click "Add New" to create one.</p>
              </div>
            )}
          </div>
        </div>
      )}

      <EditModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        type={activeTab}
        data={editingItem}
        isNew={isNewItem}
        onSave={handleSaveItem}
      />

      <ConfirmDialog
        open={pendingDelete != null}
        title="Delete this item?"
        message="The entry is removed from this browser's content. A page reload keeps the deletion; re-importing or reseeding brings it back only if it exists in the seed files."
        confirmLabel="Delete"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
