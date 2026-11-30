// The onboarding's reference library: ClickUp pages the tasks cite, exported once into config/library.json
// (like config/template.json), so players who have no ClickUp account can read them inside the app.
import fs from "node:fs";
import path from "node:path";
import type { LibraryCategory, LibraryEntry, LibraryEntrySummary } from "../../shared/types";
import { cleanLibraryText, libraryExcluded } from "./clean";

const FILE = path.resolve("config/library.json");

/** As exported: media keep their ClickUp source until the file is brought into public/library/ ("file"). */
interface RawEntry {
  slug: string;
  title: string;
  category: LibraryCategory;
  aliases?: string[];
  markdown: string;
  media?: { title: string; kind: "video" | "image" | "file"; source?: string; file?: string }[];
  source?: { docId?: string; pageId?: string; taskId?: string };
}

let cache: { mtimeMs: number; entries: LibraryEntry[]; sources: { slug: string; id: string }[] } | null = null;

export function loadLibrary(): LibraryEntry[] {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(FILE);
  } catch {
    return [];
  }
  if (cache?.mtimeMs !== stat.mtimeMs) {
    // Company pages (code of conduct, career levels) stay internal; trade-partner names are generalized.
    const raw = (JSON.parse(fs.readFileSync(FILE, "utf8")) as RawEntry[])
      .filter((e) => !libraryExcluded.has(e.slug))
      .map((e) => ({ ...e, markdown: cleanLibraryText(e.markdown) }));
    cache = {
      mtimeMs: stat.mtimeMs,
      // The ClickUp page (or task) each library page was exported from, to redirect old ClickUp links to it.
      sources: raw.flatMap((e) => [e.source?.pageId, e.source?.taskId].filter((id): id is string => !!id).map((id) => ({ slug: e.slug, id }))),
      entries: raw.map((e) => ({
        slug: e.slug,
        title: e.title,
        category: e.category,
        aliases: e.aliases ?? [],
        markdown: e.markdown,
        // ClickUp URLs never reach players: a media item is either a local file or "coming soon".
        // Files already shown inside the text (images in place) aren't listed again.
        media: (e.media ?? [])
          .filter((m) => !(m.file && e.markdown.includes(`/library/${m.file}`)))
          .map((m) => ({
            title: m.title,
            kind: m.kind,
            url: m.file ? `/library/${encodeURIComponent(path.basename(m.file))}` : null,
          })),
      })),
    };
  }
  return cache.entries;
}

export const libraryIndex = (): LibraryEntrySummary[] =>
  loadLibrary().map(({ slug, title, category, aliases }) => ({ slug, title, category, aliases }));

export const libraryEntry = (slug: string) => loadLibrary().find((e) => e.slug === slug) ?? null;

/** The library page a ClickUp URL points to (by the exported page/task id it contains), or null. */
export function libraryLinkFor(url: string): string | null {
  loadLibrary();
  const hit = cache?.sources.find((s) => url.includes(s.id));
  return hit ? `/certification/library/${hit.slug}` : null;
}
