"use client";

import {
  useState,
  useEffect,
  useTransition,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Save, ArrowUp, ArrowDown, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  resetHomepageConfig,
  saveHomepageConfig,
} from "@/actions/admin/manage-homepage";
import { MediaUrlField } from "@/components/admin/media-url-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type {
  HomepageConfigData,
  HomepageFestivalOffer,
  HomepageSectionId,
} from "@/lib/validations/homepage";
import { appConfirm } from "@/components/shared/app-dialog";
import { DEFAULT_HOMEPAGE_CONFIG } from "@/lib/content/homepage-defaults";
import { FestivalHeroBannersPanel } from "@/components/admin/festival-hero-banners-panel";
import { HERO_IMAGE_SIZE } from "@/lib/media/homepage-media-fit";
import {
  DEFAULT_HOMEPAGE_SECTION_ORDER,
  DEFAULT_HOMEPAGE_VISIBILITY,
  resolveHomepageSectionOrder,
} from "@/lib/validations/homepage";
import { cn } from "@/lib/utils";

type SectionId = HomepageSectionId | "festivalOffer";

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "festivalOffer", label: "Festival offer popup" },
  { id: "hero", label: "Hero Banners (auto-scroll)" },
  { id: "collections", label: "Collections" },
  { id: "categories", label: "Categories" },
  { id: "trending", label: "Trending" },
  { id: "world", label: "World" },
  { id: "weddingMoodboard", label: "Wedding Moodboard" },
  { id: "exploreTraditions", label: "Explore Traditions" },
  { id: "featured", label: "Featured" },
  { id: "chooseYourLook", label: "Choose Your Look" },
  { id: "styleStories", label: "Style Stories (3 cards)" },
  { id: "assurance", label: "Assurance" },
  { id: "exchange", label: "Exchange" },
];

function toDatetimeLocalValue(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type VisibilityScheduleControlsProps = {
  idPrefix: string;
  shown: boolean;
  onShownChange: (shown: boolean) => void;
  visibleFrom?: string | null;
  visibleUntil?: string | null;
  onScheduleChange: (patch: {
    visibleFrom?: string | null;
    visibleUntil?: string | null;
  }) => void;
  /** e.g. "section" or "slide" — used in helper copy */
  entityLabel?: string;
};

/**
 * Show toggle always. Date range only appears after admin opts in
 * ("Schedule a date range"). Always-on = toggle on + schedule off.
 */
function VisibilityScheduleControls({
  idPrefix,
  shown,
  onShownChange,
  visibleFrom,
  visibleUntil,
  onScheduleChange,
  entityLabel = "section",
}: VisibilityScheduleControlsProps) {
  const hasSavedSchedule = Boolean(visibleFrom || visibleUntil);
  const [scheduleOpen, setScheduleOpen] = useState(hasSavedSchedule);

  useEffect(() => {
    setScheduleOpen(Boolean(visibleFrom || visibleUntil));
  }, [idPrefix, visibleFrom, visibleUntil]);

  function setScheduleEnabled(enabled: boolean) {
    setScheduleOpen(enabled);
    if (!enabled) {
      onScheduleChange({ visibleFrom: null, visibleUntil: null });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border px-3 py-2">
        <div>
          <p className="text-sm font-medium">Show on storefront</p>
          <p className="text-xs text-muted-foreground">
            Off = hidden. On = always visible unless you add a date range below.
          </p>
        </div>
        <Switch
          checked={shown}
          onCheckedChange={onShownChange}
          aria-label={`Show ${entityLabel} on storefront`}
        />
      </div>

      {shown ? (
        <>
          <div className="flex items-center justify-between rounded-xl border px-3 py-2">
            <div>
              <p className="text-sm font-medium">Schedule a date range?</p>
              <p className="text-xs text-muted-foreground">
                Keep off for always-on. Turn on only if you want this{" "}
                {entityLabel} for a limited time.
              </p>
            </div>
            <Switch
              checked={scheduleOpen}
              onCheckedChange={setScheduleEnabled}
              aria-label={`Schedule date range for ${entityLabel}`}
            />
          </div>

          {scheduleOpen ? (
            <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-from`}>Show from</Label>
                <Input
                  id={`${idPrefix}-from`}
                  type="datetime-local"
                  value={toDatetimeLocalValue(visibleFrom)}
                  onChange={(e) =>
                    onScheduleChange({
                      visibleFrom: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-until`}>Show until</Label>
                <Input
                  id={`${idPrefix}-until`}
                  type="datetime-local"
                  value={toDatetimeLocalValue(visibleUntil)}
                  onChange={(e) =>
                    onScheduleChange({
                      visibleUntil: e.target.value
                        ? new Date(e.target.value).toISOString()
                        : null,
                    })
                  }
                />
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Outside this window the {entityLabel} stays hidden even if Show
                is on.
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

type HomepageEditorProps = {
  initialData: HomepageConfigData;
  updatedAt: string | null;
  source: "database" | "default";
};

export function HomepageEditor({
  initialData,
  updatedAt,
  source,
}: HomepageEditorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [data, setData] = useState<HomepageConfigData>({
    ...initialData,
    visibility: {
      ...DEFAULT_HOMEPAGE_VISIBILITY,
      ...(initialData.visibility ?? {}),
    },
    sectionOrder: resolveHomepageSectionOrder(initialData),
    sectionSchedule: initialData.sectionSchedule ?? {},
    festivalOffer:
      initialData.festivalOffer ?? DEFAULT_HOMEPAGE_CONFIG.festivalOffer,
  });
  const [section, setSection] = useState<SectionId>("festivalOffer");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(initialData, null, 2),
  );

  const visibility = {
    ...DEFAULT_HOMEPAGE_VISIBILITY,
    ...(data.visibility ?? {}),
  };
  const sectionOrder = resolveHomepageSectionOrder(data);
  const sectionById = Object.fromEntries(
    SECTIONS.map((item) => [item.id, item]),
  ) as Record<SectionId, (typeof SECTIONS)[number]>;

  function setSectionVisible(id: HomepageSectionId, visible: boolean) {
    setData((prev) => ({
      ...prev,
      visibility: {
        ...DEFAULT_HOMEPAGE_VISIBILITY,
        ...(prev.visibility ?? {}),
        [id]: visible,
      },
    }));
  }

  function moveSection(id: HomepageSectionId, direction: -1 | 1) {
    setData((prev) => {
      const order = resolveHomepageSectionOrder(prev);
      const index = order.indexOf(id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= order.length) return prev;
      const copy = [...order];
      const [removed] = copy.splice(index, 1);
      copy.splice(next, 0, removed);
      return { ...prev, sectionOrder: copy };
    });
  }

  function setSectionSchedule(
    id: HomepageSectionId,
    patch: { visibleFrom?: string | null; visibleUntil?: string | null },
  ) {
    setData((prev) => ({
      ...prev,
      sectionSchedule: {
        ...(prev.sectionSchedule ?? {}),
        [id]: {
          ...(prev.sectionSchedule?.[id] ?? {}),
          ...patch,
        },
      },
    }));
  }

  function save() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveHomepageConfig(data);
        if (!result.success) {
          setError(result.error);
          return;
        }
        setMessage("Homepage saved. Storefront will use the new config.");
        setJsonText(JSON.stringify(data, null, 2));
        router.refresh();
      } catch (err) {
        console.error("saveHomepageConfig threw:", err);
        setError(
          "Save failed — refresh this page (Cmd/Ctrl+Shift+R) and try again. A deploy may have updated the server.",
        );
      }
    });
  }

  function saveFromJson() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonText);
      } catch {
        setError("Invalid JSON");
        return;
      }
      try {
        const result = await saveHomepageConfig(parsed);
        if (!result.success) {
          setError(result.error);
          return;
        }
        setData(parsed as HomepageConfigData);
        setMessage("Saved from JSON.");
        router.refresh();
      } catch (err) {
        console.error("saveHomepageConfig (JSON) threw:", err);
        setError(
          "Save failed — refresh this page (Cmd/Ctrl+Shift+R) and try again.",
        );
      }
    });
  }

  async function reset() {
    if (
      !(await appConfirm(
        "Reset homepage to the built-in default? Unsaved custom edits will be lost.",
      ))
    ) {
      return;
    }
    setMessage(null);
    setError(null);
    startTransition(async () => {
      try {
        const result = await resetHomepageConfig();
        if (!result.success) {
          setError(result.error);
          return;
        }
        setData(result.data.data);
        setJsonText(JSON.stringify(result.data.data, null, 2));
        setMessage("Reset to default homepage.");
        router.refresh();
      } catch (err) {
        console.error("resetHomepageConfig threw:", err);
        setError(
          "Reset failed — refresh this page (Cmd/Ctrl+Shift+R) and try again.",
        );
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            Source:{" "}
            <span className="font-medium text-foreground">
              {source === "database" ? "Database" : "Built-in default"}
            </span>
            {updatedAt ? (
              <>
                {" "}
                · Last saved {new Date(updatedAt).toLocaleString("en-IN")}
              </>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Edit copy, links, and media. Any image slot accepts a video (and
            vice versa). Assurance/Exchange icons stay fixed by index.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={reset}
            disabled={isPending}
            className="gap-2"
          >
            <RotateCcw className="size-4" />
            Reset default
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={isPending}
            className="gap-2"
          >
            <Save className="size-4" />
            {isPending ? "Saving..." : "Save homepage"}
          </Button>
        </div>
      </div>

      {message ? (
        <p className="rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sections</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div
              className={cn(
                "rounded-xl border p-2",
                section === "festivalOffer"
                  ? "border-[#8b2e2e] bg-[#8b2e2e]/5"
                  : "border-border",
              )}
            >
              <button
                type="button"
                onClick={() => setSection("festivalOffer")}
                className="w-full text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">Festival offer popup</span>
                  {data.festivalOffer?.enabled ? (
                    <Eye className="size-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <EyeOff className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Schedule Diwali / festive budget modal in advance
                </p>
              </button>
            </div>
            {sectionOrder.map((id, index) => {
              const item = sectionById[id] ?? {
                id,
                label: id,
              };
              const visible = visibility[id] !== false;
              const schedule = data.sectionSchedule?.[id];
              const hasSchedule = Boolean(
                schedule?.visibleFrom || schedule?.visibleUntil,
              );
              const active = section === id;
              return (
                <div
                  key={id}
                  className={cn(
                    "rounded-xl border p-2",
                    active
                      ? "border-[#8b2e2e] bg-[#8b2e2e]/5"
                      : "border-border",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSection(id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{item.label}</span>
                      {!visible ? (
                        <EyeOff className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <Eye className="size-3.5 shrink-0 text-emerald-600" />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {hasSchedule ? "Scheduled window" : `id: ${id}`}
                    </p>
                  </button>
                  <div className="mt-2 flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={index === 0}
                      onClick={() => moveSection(id, -1)}
                      aria-label={`Move ${item.label} up`}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={index === sectionOrder.length - 1}
                      onClick={() => moveSection(id, 1)}
                      aria-label={`Move ${item.label} down`}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-1 w-full text-xs"
              onClick={() =>
                setData((prev) => ({
                  ...prev,
                  sectionOrder: [...DEFAULT_HOMEPAGE_SECTION_ORDER],
                }))
              }
            >
              Reset section order
            </Button>
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-4">
          {section === "festivalOffer" ? (
            <FestivalOfferForm data={data} setData={setData} />
          ) : (
            <>
          {visibility[section] === false ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              This section is hidden on the storefront. Turn on “Show on
              storefront” below to show it again.
            </p>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Visibility · {sectionById[section]?.label ?? section}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <VisibilityScheduleControls
                idPrefix={`section-${section}`}
                entityLabel="section"
                shown={visibility[section] !== false}
                onShownChange={(checked) =>
                  setSectionVisible(section, checked)
                }
                visibleFrom={data.sectionSchedule?.[section]?.visibleFrom}
                visibleUntil={data.sectionSchedule?.[section]?.visibleUntil}
                onScheduleChange={(patch) =>
                  setSectionSchedule(section, patch)
                }
              />
            </CardContent>
          </Card>
          {section === "hero" ? (
            <HeroForm data={data} setData={setData} />
          ) : null}
          {section === "collections" ? (
            <CollectionsForm data={data} setData={setData} />
          ) : null}
          {section === "categories" ? (
            <CategoriesForm data={data} setData={setData} />
          ) : null}
          {section === "trending" ? (
            <TrendingForm data={data} setData={setData} />
          ) : null}
          {section === "world" ? (
            <WorldForm data={data} setData={setData} />
          ) : null}
          {section === "weddingMoodboard" ? (
            <WeddingMoodboardForm data={data} setData={setData} />
          ) : null}
          {section === "exploreTraditions" ? (
            <ExploreTraditionsForm data={data} setData={setData} />
          ) : null}
          {section === "featured" ? (
            <FeaturedForm data={data} setData={setData} />
          ) : null}
          {section === "chooseYourLook" ? (
            <ChooseLookForm data={data} setData={setData} />
          ) : null}
          {section === "styleStories" ? (
            <StyleStoriesForm data={data} setData={setData} />
          ) : null}
          {section === "assurance" ? (
            <AssuranceForm data={data} setData={setData} />
          ) : null}
          {section === "exchange" ? (
            <ExchangeForm data={data} setData={setData} />
          ) : null}
            </>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Advanced JSON</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setShowJson((v) => !v);
              setJsonText(JSON.stringify(data, null, 2));
            }}
          >
            {showJson ? "Hide" : "Show"} JSON
          </Button>
        </CardHeader>
        {showJson ? (
          <CardContent className="space-y-3">
            <Textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="min-h-[320px] font-mono text-xs"
            />
            <Button
              type="button"
              onClick={saveFromJson}
              disabled={isPending}
              className="gap-2"
            >
              <Save className="size-4" />
              Save JSON
            </Button>
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}

type FormProps = {
  data: HomepageConfigData;
  setData: Dispatch<SetStateAction<HomepageConfigData>>;
};

function Field({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <Label>{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function CollectionsForm({ data, setData }: FormProps) {
  const section = data.collections;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Collections mosaic</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                collections: { ...prev.collections, title },
              }))
            }
          />
          <Field
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                collections: { ...prev.collections, subtitle },
              }))
            }
          />
        </div>
        {section.cards.map((card, index) => (
          <div key={card.id} className="space-y-3 rounded-xl border p-4">
            <p className="text-sm font-medium">
              Card · {card.id}
              {card.span === "tall" ? " (tall)" : ""}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Title"
                value={card.title}
                onChange={(title) =>
                  setData((prev) => ({
                    ...prev,
                    collections: {
                      ...prev.collections,
                      cards: prev.collections.cards.map((c, i) =>
                        i === index ? { ...c, title } : c,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Subtitle"
                value={card.subtitle ?? ""}
                onChange={(subtitle) =>
                  setData((prev) => ({
                    ...prev,
                    collections: {
                      ...prev.collections,
                      cards: prev.collections.cards.map((c, i) =>
                        i === index
                          ? { ...c, subtitle: subtitle || undefined }
                          : c,
                      ),
                    },
                  }))
                }
              />
              <Field
                className="sm:col-span-2"
                label="Href"
                value={card.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    collections: {
                      ...prev.collections,
                      cards: prev.collections.cards.map((c, i) =>
                        i === index ? { ...c, href } : c,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Media (image or video)"
                value={card.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    collections: {
                      ...prev.collections,
                      cards: prev.collections.cards.map((c, i) =>
                        i === index ? { ...c, image } : c,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function CategoriesForm({ data, setData }: FormProps) {
  const section = data.categories;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Shop by categories</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                categories: { ...prev.categories, title },
              }))
            }
          />
          <Field
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                categories: { ...prev.categories, subtitle },
              }))
            }
          />
        </div>
        <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-3">
          <Field
            label="View all count"
            value={section.viewAll.countLabel}
            onChange={(countLabel) =>
              setData((prev) => ({
                ...prev,
                categories: {
                  ...prev.categories,
                  viewAll: { ...prev.categories.viewAll, countLabel },
                },
              }))
            }
          />
          <Field
            label="View all caption"
            value={section.viewAll.caption}
            onChange={(caption) =>
              setData((prev) => ({
                ...prev,
                categories: {
                  ...prev.categories,
                  viewAll: { ...prev.categories.viewAll, caption },
                },
              }))
            }
          />
          <Field
            label="View all href"
            value={section.viewAll.href}
            onChange={(href) =>
              setData((prev) => ({
                ...prev,
                categories: {
                  ...prev.categories,
                  viewAll: { ...prev.categories.viewAll, href },
                },
              }))
            }
          />
        </div>
        {section.items.map((item, index) => (
          <div key={`${item.name}-${index}`} className="space-y-3 rounded-xl border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Name"
                value={item.name}
                onChange={(name) =>
                  setData((prev) => ({
                    ...prev,
                    categories: {
                      ...prev.categories,
                      items: prev.categories.items.map((c, i) =>
                        i === index ? { ...c, name } : c,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Href"
                value={item.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    categories: {
                      ...prev.categories,
                      items: prev.categories.items.map((c, i) =>
                        i === index ? { ...c, href } : c,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Media (image or video)"
                value={item.image}
                previewClassName="h-20 w-20 sm:w-20"
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    categories: {
                      ...prev.categories,
                      items: prev.categories.items.map((c, i) =>
                        i === index ? { ...c, image } : c,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function TrendingForm({ data, setData }: FormProps) {
  const section = data.trending;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Trending</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                trending: { ...prev.trending, title },
              }))
            }
          />
          <Field
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                trending: { ...prev.trending, subtitle },
              }))
            }
          />
        </div>
        {section.items.map((item, index) => (
          <div key={`${item.title}-${index}`} className="space-y-3 rounded-xl border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Title"
                value={item.title}
                onChange={(title) =>
                  setData((prev) => ({
                    ...prev,
                    trending: {
                      ...prev.trending,
                      items: prev.trending.items.map((t, i) =>
                        i === index ? { ...t, title } : t,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Href"
                value={item.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    trending: {
                      ...prev.trending,
                      items: prev.trending.items.map((t, i) =>
                        i === index ? { ...t, href } : t,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Media (image or video)"
                value={item.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    trending: {
                      ...prev.trending,
                      items: prev.trending.items.map((t, i) =>
                        i === index ? { ...t, image } : t,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function WorldForm({ data, setData }: FormProps) {
  const section = data.world;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">VIDYORA World</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                world: { ...prev.world, title },
              }))
            }
          />
          <Field
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                world: { ...prev.world, subtitle },
              }))
            }
          />
        </div>

        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">Wedding</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Title"
              value={section.wedding.title}
              onChange={(title) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    wedding: { ...prev.world.wedding, title },
                  },
                }))
              }
            />
            <Field
              label="Href"
              value={section.wedding.href}
              onChange={(href) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    wedding: { ...prev.world.wedding, href },
                  },
                }))
              }
            />
            <Field
              className="sm:col-span-2"
              label="Subtitle"
              value={section.wedding.subtitle}
              onChange={(subtitle) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    wedding: { ...prev.world.wedding, subtitle },
                  },
                }))
              }
            />
            <MediaUrlField
              className="sm:col-span-2"
              label="Media (image or video)"
              value={section.wedding.image}
              onChange={(image) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    wedding: { ...prev.world.wedding, image },
                  },
                }))
              }
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">Diamond</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Title"
              value={section.diamond.title}
              onChange={(title) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    diamond: { ...prev.world.diamond, title },
                  },
                }))
              }
            />
            <Field
              label="Href"
              value={section.diamond.href}
              onChange={(href) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    diamond: { ...prev.world.diamond, href },
                  },
                }))
              }
            />
            <MediaUrlField
              className="sm:col-span-2"
              label="Media (image or video)"
              value={section.diamond.videoSrc}
              onChange={(videoSrc) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    diamond: { ...prev.world.diamond, videoSrc },
                  },
                }))
              }
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">Gold</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Title"
              value={section.gold.title}
              onChange={(title) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    gold: { ...prev.world.gold, title },
                  },
                }))
              }
            />
            <Field
              label="Href"
              value={section.gold.href}
              onChange={(href) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    gold: { ...prev.world.gold, href },
                  },
                }))
              }
            />
            <MediaUrlField
              className="sm:col-span-2"
              label="Media (image or video)"
              value={section.gold.image}
              onChange={(image) =>
                setData((prev) => ({
                  ...prev,
                  world: {
                    ...prev.world,
                    gold: { ...prev.world.gold, image },
                  },
                }))
              }
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function FeaturedForm({ data, setData }: FormProps) {
  const section = data.featured;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Featured products</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Title"
          value={section.title}
          onChange={(title) =>
            setData((prev) => ({
              ...prev,
              featured: { ...prev.featured, title },
            }))
          }
        />
        <Field
          label="Subtitle"
          value={section.subtitle}
          onChange={(subtitle) =>
            setData((prev) => ({
              ...prev,
              featured: { ...prev.featured, subtitle },
            }))
          }
        />
        <Field
          className="sm:col-span-2"
          label="View all href"
          value={section.viewAllHref}
          onChange={(viewAllHref) =>
            setData((prev) => ({
              ...prev,
              featured: { ...prev.featured, viewAllHref },
            }))
          }
        />
      </CardContent>
    </Card>
  );
}

function AssuranceForm({ data, setData }: FormProps) {
  const section = data.assurance;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Assurance</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title prefix"
            value={section.titlePrefix}
            onChange={(titlePrefix) =>
              setData((prev) => ({
                ...prev,
                assurance: { ...prev.assurance, titlePrefix },
              }))
            }
          />
          <Field
            label="Title accent"
            value={section.titleAccent}
            onChange={(titleAccent) =>
              setData((prev) => ({
                ...prev,
                assurance: { ...prev.assurance, titleAccent },
              }))
            }
          />
          <Field
            className="sm:col-span-2"
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                assurance: { ...prev.assurance, subtitle },
              }))
            }
          />
        </div>
        {section.items.map((item, index) => (
          <Field
            key={index}
            label={`Label ${index + 1} (icon fixed by index)`}
            value={item.label}
            onChange={(label) =>
              setData((prev) => ({
                ...prev,
                assurance: {
                  ...prev.assurance,
                  items: prev.assurance.items.map((a, i) =>
                    i === index ? { label } : a,
                  ) as HomepageConfigData["assurance"]["items"],
                },
              }))
            }
          />
        ))}
      </CardContent>
    </Card>
  );
}

function ExchangeForm({ data, setData }: FormProps) {
  const section = data.exchange;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Exchange program</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                exchange: { ...prev.exchange, title },
              }))
            }
          />
          <Field
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                exchange: { ...prev.exchange, subtitle },
              }))
            }
          />
        </div>
        {section.items.map((item, index) => (
          <Field
            key={index}
            label={`Label ${index + 1} (icon fixed by index)`}
            value={item.label}
            onChange={(label) =>
              setData((prev) => ({
                ...prev,
                exchange: {
                  ...prev.exchange,
                  items: prev.exchange.items.map((a, i) =>
                    i === index ? { label } : a,
                  ) as HomepageConfigData["exchange"]["items"],
                },
              }))
            }
          />
        ))}
      </CardContent>
    </Card>
  );
}

function createEmptyHeroSlide(
  layout: "overlay" | "mediaOnly" = "overlay",
): HomepageConfigData["hero"]["slides"][number] {
  const id = `hero-${Date.now().toString(36)}`;
  return {
    id,
    layout,
    image: "/images/banners/under-30k.jpg?v=3",
    alt: layout === "mediaOnly" ? "Hero media banner" : "New hero banner",
    panelColor: "#628f8b",
    panelClassName: "left-[50%]",
    contentAlign: "right",
    eyebrow: layout === "mediaOnly" ? undefined : "PRESENTS",
    titleMode: "serif",
    titleLines: [layout === "mediaOnly" ? "Media banner" : "New banner"],
    subtitle:
      layout === "mediaOnly"
        ? "Media-only slide"
        : "Update media, title and CTA for this slide",
    cta: "SHOP NOW",
    ctaHref: "/products",
    ctaClassName: "bg-white text-[#2b1a16] hover:bg-neutral-100",
    isActive: true,
  };
}

function HeroForm({ data, setData }: FormProps) {
  function moveSlide(index: number, direction: -1 | 1) {
    setData((prev) => {
      const next = index + direction;
      if (next < 0 || next >= prev.hero.slides.length) return prev;
      const slides = [...prev.hero.slides];
      const [item] = slides.splice(index, 1);
      slides.splice(next, 0, item);
      return { ...prev, hero: { ...prev.hero, slides } };
    });
  }

  async function removeSlide(index: number) {
    if (data.hero.slides.length <= 1) {
      return;
    }
    const slide = data.hero.slides[index];
    if (!slide) return;
    const label =
      (Array.isArray(slide.titleLines) && slide.titleLines.filter(Boolean).join(" ")) ||
      slide.alt ||
      slide.id;
    const ok = await appConfirm(
      `Delete hero banner “${label}”? This cannot be undone until you save.`,
      { confirmLabel: "Delete", cancelLabel: "Keep" },
    );
    if (!ok) return;
    setData((prev) => {
      if (prev.hero.slides.length <= 1) return prev;
      if (index < 0 || index >= prev.hero.slides.length) return prev;
      return {
        ...prev,
        hero: {
          ...prev.hero,
          slides: prev.hero.slides.filter((_, i) => i !== index),
        },
      };
    });
  }

  function addSlide(layout: "overlay" | "mediaOnly" = "overlay") {
    setData((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        slides: [...prev.hero.slides, createEmptyHeroSlide(layout)],
      },
    }));
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">
            Hero banners (auto-scrolling)
          </CardTitle>
          <p className="mt-1.5 text-sm font-normal text-muted-foreground">
            Overlay banners include text + CTA. Media-only banners show just an
            image or video (no copy or buttons). Festival banners above are
            auto-managed by calendar. At least one manual slide is required.
          </p>
          <div className="mt-3 rounded-lg border border-[#ead9c4] bg-[#faf7f5] px-3 py-2.5 text-sm">
            <p className="font-semibold text-[#8b2e2e]">
              Required banner image size · {HERO_IMAGE_SIZE.label} (16:9)
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Banner images, mobile images and poster stills must match these
              dimensions to upload. Keep text and jewellery centered for the
              desktop crop.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => addSlide("overlay")}
          >
            <Plus className="size-4" />
            Add with text
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => addSlide("mediaOnly")}
          >
            <Plus className="size-4" />
            Add media only
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <FestivalHeroBannersPanel />

        <div className="border-t pt-4">
          <p className="mb-4 text-sm font-medium text-neutral-800">
            Manual hero banners
          </p>
        </div>

        {data.hero.slides.map((slide, index) => {
          const isMediaOnly = (slide.layout ?? "overlay") === "mediaOnly";
          return (
          <div key={slide.id} className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">
                  Slide {index + 1} · {slide.id}
                </p>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase",
                    isMediaOnly
                      ? "bg-neutral-100 text-neutral-600"
                      : "bg-[#f6ead7] text-[#8b2e2e]",
                  )}
                >
                  {isMediaOnly ? "Media only" : "With text"}
                </span>
                {slide.isActive === false ? (
                  <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    Hidden
                  </span>
                ) : slide.visibleFrom || slide.visibleUntil ? (
                  <span className="text-[10px] font-medium tracking-wide text-amber-700 uppercase">
                    Scheduled
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={index === 0}
                  onClick={() => moveSlide(index, -1)}
                  aria-label="Move slide up"
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={index === data.hero.slides.length - 1}
                  onClick={() => moveSlide(index, 1)}
                  aria-label="Move slide down"
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1 text-red-600 hover:bg-red-50 hover:text-red-700"
                  disabled={data.hero.slides.length <= 1}
                  onClick={() => void removeSlide(index)}
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#ead9c4]/80 bg-[#faf7f5]/80 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-neutral-800">
                  Media only (no text / button)
                </p>
                <p className="text-xs text-muted-foreground">
                  When on, storefront shows only the image or video — full bleed.
                </p>
              </div>
              <Switch
                checked={isMediaOnly}
                onCheckedChange={(checked) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              layout: checked ? "mediaOnly" : "overlay",
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Alt text"
                value={slide.alt}
                onChange={(alt) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, alt } : s,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Main banner media (image or video)"
                fit="hero"
                value={slide.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, image } : s,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Mobile banner media (optional)"
                fit="heroMobile"
                value={slide.imageMobile ?? ""}
                onChange={(imageMobile) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              imageMobile: imageMobile.trim()
                                ? imageMobile
                                : null,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Video poster / fallback still (optional)"
                fit="hero"
                value={slide.poster ?? ""}
                onChange={(poster) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              poster: poster.trim() ? poster : null,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Mobile video poster (optional)"
                fit="heroMobile"
                value={slide.posterMobile ?? ""}
                onChange={(posterMobile) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, posterMobile: posterMobile.trim() || null } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Mobile focal point (object-position)"
                value={slide.objectPositionMobile ?? ""}
                onChange={(objectPositionMobile) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              objectPositionMobile: objectPositionMobile.trim()
                                ? objectPositionMobile
                                : null,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Desktop focal point (object-position)"
                value={slide.objectPosition ?? ""}
                onChange={(objectPosition) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              objectPosition: objectPosition.trim()
                                ? objectPosition
                                : null,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />

              {!isMediaOnly ? (
                <>
              <Field
                label="Eyebrow"
                value={slide.eyebrow ?? ""}
                onChange={(eyebrow) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? { ...s, eyebrow: eyebrow || undefined }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Title mode"
                value={slide.titleMode}
                onChange={(titleMode) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              titleMode: titleMode as typeof s.titleMode,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Title lines ( | separated)"
                value={(slide.titleLines ?? []).join(" | ")}
                onChange={(raw) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              titleLines: raw
                                .split("|")
                                .map((part) => part.trim())
                                .filter(Boolean),
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                className="sm:col-span-2"
                label="Subtitle"
                value={slide.subtitle}
                onChange={(subtitle) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, subtitle } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="CTA"
                value={slide.cta}
                onChange={(cta) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, cta } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="CTA href"
                value={slide.ctaHref}
                onChange={(ctaHref) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, ctaHref } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Panel color"
                value={slide.panelColor}
                onChange={(panelColor) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, panelColor } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Panel className"
                value={slide.panelClassName}
                onChange={(panelClassName) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, panelClassName } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Content align"
                value={slide.contentAlign}
                onChange={(contentAlign) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index
                          ? {
                              ...s,
                              contentAlign:
                                contentAlign as typeof s.contentAlign,
                            }
                          : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="CTA className"
                value={slide.ctaClassName}
                onChange={(ctaClassName) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, ctaClassName } : s,
                      ),
                    },
                  }))
                }
              />
                </>
              ) : null}
            </div>

            <div className="border-t pt-4">
              <VisibilityScheduleControls
                idPrefix={`hero-${slide.id}`}
                entityLabel="slide"
                shown={slide.isActive !== false}
                onShownChange={(checked) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, isActive: checked } : s,
                      ),
                    },
                  }))
                }
                visibleFrom={slide.visibleFrom}
                visibleUntil={slide.visibleUntil}
                onScheduleChange={(patch) =>
                  setData((prev) => ({
                    ...prev,
                    hero: {
                      ...prev.hero,
                      slides: prev.hero.slides.map((s, i) =>
                        i === index ? { ...s, ...patch } : s,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
          );
        })}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            className="flex-1 gap-1.5"
            onClick={() => addSlide("overlay")}
          >
            <Plus className="size-4" />
            Add with text / CTA
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex-1 gap-1.5"
            onClick={() => addSlide("mediaOnly")}
          >
            <Plus className="size-4" />
            Add media only (image / video)
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ChooseLookForm({ data, setData }: FormProps) {
  const section = data.chooseYourLook;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Choose Your Look</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <Field
          label="Title"
          value={section.title}
          onChange={(title) =>
            setData((prev) => ({
              ...prev,
              chooseYourLook: { ...prev.chooseYourLook, title },
            }))
          }
        />
        {section.looks.map((look, index) => (
          <div key={look.id} className="space-y-3 rounded-xl border p-4">
            <p className="text-sm font-medium">Look · {look.id}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Title"
                value={look.title}
                onChange={(title) =>
                  setData((prev) => ({
                    ...prev,
                    chooseYourLook: {
                      ...prev.chooseYourLook,
                      looks: prev.chooseYourLook.looks.map((l, i) =>
                        i === index ? { ...l, title } : l,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Href"
                value={look.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    chooseYourLook: {
                      ...prev.chooseYourLook,
                      looks: prev.chooseYourLook.looks.map((l, i) =>
                        i === index ? { ...l, href } : l,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Media (image or video)"
                value={look.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    chooseYourLook: {
                      ...prev.chooseYourLook,
                      looks: prev.chooseYourLook.looks.map((l, i) =>
                        i === index ? { ...l, image } : l,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function StyleStoriesForm({ data, setData }: FormProps) {
  const section = data.styleStories;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Style Stories</CardTitle>
        <p className="text-sm font-normal text-muted-foreground">
          Edit each card separately (title, poster, media, link). Videos
          autoplay when the card is active.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Eyebrow"
            value={section.eyebrow}
            onChange={(eyebrow) =>
              setData((prev) => ({
                ...prev,
                styleStories: { ...prev.styleStories, eyebrow },
              }))
            }
          />
          <Field
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                styleStories: { ...prev.styleStories, title },
              }))
            }
          />
          <Field
            className="sm:col-span-2"
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                styleStories: { ...prev.styleStories, subtitle },
              }))
            }
          />
        </div>

        {section.stories.map((story, index) => (
          <div key={story.id} className="space-y-3 rounded-xl border p-4">
            <p className="text-sm font-medium">
              Card {index + 1} · {story.id}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Title"
                value={story.title}
                onChange={(title) =>
                  setData((prev) => ({
                    ...prev,
                    styleStories: {
                      ...prev.styleStories,
                      stories: prev.styleStories.stories.map((s, i) =>
                        i === index ? { ...s, title } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Href"
                value={story.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    styleStories: {
                      ...prev.styleStories,
                      stories: prev.styleStories.stories.map((s, i) =>
                        i === index ? { ...s, href } : s,
                      ),
                    },
                  }))
                }
              />
              <Field
                className="sm:col-span-2"
                label="Subtitle"
                value={story.subtitle}
                onChange={(subtitle) =>
                  setData((prev) => ({
                    ...prev,
                    styleStories: {
                      ...prev.styleStories,
                      stories: prev.styleStories.stories.map((s, i) =>
                        i === index ? { ...s, subtitle } : s,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Poster image"
                value={story.poster}
                onChange={(poster) =>
                  setData((prev) => ({
                    ...prev,
                    styleStories: {
                      ...prev.styleStories,
                      stories: prev.styleStories.stories.map((s, i) =>
                        i === index ? { ...s, poster } : s,
                      ),
                    },
                  }))
                }
                hint="Cover shown behind / when inactive. Prefer an image."
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Main media (image or video)"
                value={story.media}
                onChange={(media) =>
                  setData((prev) => ({
                    ...prev,
                    styleStories: {
                      ...prev.styleStories,
                      stories: prev.styleStories.stories.map((s, i) =>
                        i === index ? { ...s, media } : s,
                      ),
                    },
                  }))
                }
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ExploreTraditionsForm({ data, setData }: FormProps) {
  const section = data.exploreTraditions;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Explore the Traditions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <Field
          label="Section title"
          value={section.title}
          onChange={(title) =>
            setData((prev) => ({
              ...prev,
              exploreTraditions: { ...prev.exploreTraditions, title },
            }))
          }
        />
        {section.items.map((item, index) => (
          <div key={item.id} className="space-y-3 rounded-xl border p-4">
            <p className="text-sm font-medium">
              Tradition {index + 1} · {item.id}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Title"
                value={item.title}
                onChange={(title) =>
                  setData((prev) => ({
                    ...prev,
                    exploreTraditions: {
                      ...prev.exploreTraditions,
                      items: prev.exploreTraditions.items.map((t, i) =>
                        i === index ? { ...t, title } : t,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Href"
                value={item.href}
                onChange={(href) =>
                  setData((prev) => ({
                    ...prev,
                    exploreTraditions: {
                      ...prev.exploreTraditions,
                      items: prev.exploreTraditions.items.map((t, i) =>
                        i === index ? { ...t, href } : t,
                      ),
                    },
                  }))
                }
              />
              <Field
                className="sm:col-span-2"
                label="Subtitle"
                value={item.subtitle}
                onChange={(subtitle) =>
                  setData((prev) => ({
                    ...prev,
                    exploreTraditions: {
                      ...prev.exploreTraditions,
                      items: prev.exploreTraditions.items.map((t, i) =>
                        i === index ? { ...t, subtitle } : t,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                className="sm:col-span-2"
                label="Main media (image or video)"
                value={item.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    exploreTraditions: {
                      ...prev.exploreTraditions,
                      items: prev.exploreTraditions.items.map((t, i) =>
                        i === index ? { ...t, image } : t,
                      ),
                    },
                  }))
                }
              />
            </div>
            <div className="space-y-3 border-t pt-3">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Moment pins
              </p>
              {item.moments.map((moment, mIndex) => (
                <div
                  key={`${moment.label}-${mIndex}`}
                  className="grid gap-3 rounded-md bg-muted/30 p-3 sm:grid-cols-2"
                >
                  <Field
                    label="Label"
                    value={moment.label}
                    onChange={(label) =>
                      setData((prev) => ({
                        ...prev,
                        exploreTraditions: {
                          ...prev.exploreTraditions,
                          items: prev.exploreTraditions.items.map((t, i) =>
                            i === index
                              ? {
                                  ...t,
                                  moments: t.moments.map((m, mi) =>
                                    mi === mIndex ? { ...m, label } : m,
                                  ),
                                }
                              : t,
                          ),
                        },
                      }))
                    }
                  />
                  <MediaUrlField
                    label="Media"
                    value={moment.image}
                    onChange={(image) =>
                      setData((prev) => ({
                        ...prev,
                        exploreTraditions: {
                          ...prev.exploreTraditions,
                          items: prev.exploreTraditions.items.map((t, i) =>
                            i === index
                              ? {
                                  ...t,
                                  moments: t.moments.map((m, mi) =>
                                    mi === mIndex ? { ...m, image } : m,
                                  ),
                                }
                              : t,
                          ),
                        },
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function WeddingMoodboardForm({ data, setData }: FormProps) {
  const section = data.weddingMoodboard;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Wedding Moodboard</CardTitle>
        <p className="text-sm font-normal text-muted-foreground">
          Edit copy, CTA, polaroid photos (image or video), and sticky notes.
          Layout positions stay as designed.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Eyebrow"
            value={section.eyebrow}
            onChange={(eyebrow) =>
              setData((prev) => ({
                ...prev,
                weddingMoodboard: { ...prev.weddingMoodboard, eyebrow },
              }))
            }
          />
          <Field
            label="CTA label"
            value={section.ctaLabel}
            onChange={(ctaLabel) =>
              setData((prev) => ({
                ...prev,
                weddingMoodboard: { ...prev.weddingMoodboard, ctaLabel },
              }))
            }
          />
          <Field
            className="sm:col-span-2"
            label="Title"
            value={section.title}
            onChange={(title) =>
              setData((prev) => ({
                ...prev,
                weddingMoodboard: { ...prev.weddingMoodboard, title },
              }))
            }
          />
          <Field
            className="sm:col-span-2"
            label="Subtitle"
            value={section.subtitle}
            onChange={(subtitle) =>
              setData((prev) => ({
                ...prev,
                weddingMoodboard: { ...prev.weddingMoodboard, subtitle },
              }))
            }
          />
          <Field
            className="sm:col-span-2"
            label="CTA href"
            value={section.href}
            onChange={(href) =>
              setData((prev) => ({
                ...prev,
                weddingMoodboard: { ...prev.weddingMoodboard, href },
              }))
            }
          />
        </div>

        <div className="space-y-4">
          <p className="text-sm font-medium">Polaroids</p>
          {section.polaroids.map((item, index) => (
            <div key={`${item.caption}-${index}`} className="space-y-3 rounded-xl border p-4">
              <p className="text-sm font-medium">Polaroid {index + 1}</p>
              <Field
                label="Caption"
                value={item.caption}
                onChange={(caption) =>
                  setData((prev) => ({
                    ...prev,
                    weddingMoodboard: {
                      ...prev.weddingMoodboard,
                      polaroids: prev.weddingMoodboard.polaroids.map((p, i) =>
                        i === index ? { ...p, caption } : p,
                      ),
                    },
                  }))
                }
              />
              <MediaUrlField
                label="Media (image or video)"
                value={item.image}
                onChange={(image) =>
                  setData((prev) => ({
                    ...prev,
                    weddingMoodboard: {
                      ...prev.weddingMoodboard,
                      polaroids: prev.weddingMoodboard.polaroids.map((p, i) =>
                        i === index ? { ...p, image } : p,
                      ),
                    },
                  }))
                }
              />
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <p className="text-sm font-medium">Notes</p>
          {section.notes.map((note, index) => (
            <div key={`${note.label}-${index}`} className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <Field
                label="Label"
                value={note.label ?? ""}
                onChange={(label) =>
                  setData((prev) => ({
                    ...prev,
                    weddingMoodboard: {
                      ...prev.weddingMoodboard,
                      notes: prev.weddingMoodboard.notes.map((n, i) =>
                        i === index
                          ? { ...n, label: label || undefined }
                          : n,
                      ),
                    },
                  }))
                }
              />
              <Field
                label="Text"
                value={note.text}
                onChange={(text) =>
                  setData((prev) => ({
                    ...prev,
                    weddingMoodboard: {
                      ...prev.weddingMoodboard,
                      notes: prev.weddingMoodboard.notes.map((n, i) =>
                        i === index ? { ...n, text } : n,
                      ),
                    },
                  }))
                }
              />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}


function FestivalOfferForm({ data, setData }: FormProps) {
  const offer: HomepageFestivalOffer =
    data.festivalOffer ?? DEFAULT_HOMEPAGE_CONFIG.festivalOffer!;

  function patch(next: Partial<HomepageFestivalOffer>) {
    setData((prev) => ({
      ...prev,
      festivalOffer: {
        ...(prev.festivalOffer ?? DEFAULT_HOMEPAGE_CONFIG.festivalOffer!),
        ...next,
      },
    }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Festival offer popup</CardTitle>
        <p className="text-sm text-muted-foreground">
          Tanishq-style budget modal. Turn it on and set From / Until dates
          before Diwali or any festival — it opens automatically on the
          homepage during that window.
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <VisibilityScheduleControls
          idPrefix="festival-offer"
          entityLabel="popup"
          shown={offer.enabled}
          onShownChange={(enabled) => patch({ enabled })}
          visibleFrom={offer.visibleFrom}
          visibleUntil={offer.visibleUntil}
          onScheduleChange={(schedule) => patch(schedule)}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Campaign id"
            value={offer.id}
            onChange={(id) => patch({ id: id || "festive-budget" })}
          />
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="festival-freq">
              Show again after dismiss
            </label>
            <select
              id="festival-freq"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={offer.frequency}
              onChange={(event) =>
                patch({
                  frequency: event.target
                    .value as HomepageFestivalOffer["frequency"],
                })
              }
            >
              <option value="once">Once (never again for this id)</option>
              <option value="daily">Once per day</option>
              <option value="session">Once per browser tab</option>
            </select>
          </div>
        </div>

        <Field
          label="Title"
          value={offer.title}
          onChange={(title) => patch({ title })}
        />
        <Field
          label="Subtitle (before highlight)"
          value={offer.subtitle}
          onChange={(subtitle) => patch({ subtitle })}
        />
        <Field
          label="Highlight pill"
          value={offer.highlight}
          onChange={(highlight) => patch({ highlight })}
        />

        <div className="space-y-3">
          <p className="text-sm font-medium">Polaroid images (2–4)</p>
          {offer.images.map((image, index) => (
            <div
              key={`${image.src}-${index}`}
              className="grid gap-3 rounded-xl border p-3 sm:grid-cols-2"
            >
              <Field
                label="Image URL"
                value={image.src}
                onChange={(src) =>
                  patch({
                    images: offer.images.map((img, i) =>
                      i === index ? { ...img, src } : img,
                    ),
                  })
                }
              />
              <Field
                label="Alt text"
                value={image.alt}
                onChange={(alt) =>
                  patch({
                    images: offer.images.map((img, i) =>
                      i === index ? { ...img, alt } : img,
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium">Budget buttons</p>
          {offer.budgets.map((budget, index) => (
            <div
              key={budget.id}
              className="grid gap-3 rounded-xl border p-3 sm:grid-cols-3"
            >
              <Field
                label="Label"
                value={budget.label}
                onChange={(label) =>
                  patch({
                    budgets: offer.budgets.map((b, i) =>
                      i === index ? { ...b, label } : b,
                    ),
                  })
                }
              />
              <Field
                label="Link"
                value={budget.href}
                onChange={(href) =>
                  patch({
                    budgets: offer.budgets.map((b, i) =>
                      i === index ? { ...b, href } : b,
                    ),
                  })
                }
              />
              <Field
                label="Id"
                value={budget.id}
                onChange={(id) =>
                  patch({
                    budgets: offer.budgets.map((b, i) =>
                      i === index ? { ...b, id: id || b.id } : b,
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
