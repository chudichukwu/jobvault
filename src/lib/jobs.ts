// Pure job logic — no chrome.* APIs, unit-testable in Node.
import {
  STATUSES,
  type FilterOptions,
  type ImportResult,
  type Job,
  type JobInput,
  type JobStatus,
  type JobUpdate,
  type SortKey,
  type StatusCounts,
} from "./types";

export { STATUSES, STATUS_LABELS } from "./types";
export type * from "./types";

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|mc_|ref$|source$|trk$|trackingid$)/i;

export function normalizeUrl(rawUrl: unknown): string {
  try {
    const url = new URL(String(rawUrl).trim());
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.slice(0, -1);
    }
    return url.toString();
  } catch {
    return rawUrl ? String(rawUrl).trim() : "";
  }
}

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
const isUnknown = (value: unknown): boolean =>
  !clean(value) || /^unknown( title| company)?$/i.test(clean(value));
const isStatus = (value: unknown): value is JobStatus =>
  typeof value === "string" && (STATUSES as readonly string[]).includes(value);

export function sourceFromUrl(rawUrl: unknown): string {
  try {
    const host = new URL(String(rawUrl)).hostname.replace(/^www\./, "");
    const known: Record<string, string> = {
      "linkedin.com": "LinkedIn",
      "indeed.com": "Indeed",
      "glassdoor.com": "Glassdoor",
      "wellfound.com": "Wellfound",
      "ziprecruiter.com": "ZipRecruiter",
      "myjobmag.com": "MyJobMag",
      "jobberman.com": "Jobberman",
      "hotnigerianjobs.com": "Hot Nigerian Jobs",
    };
    for (const [domain, name] of Object.entries(known)) {
      if (host === domain || host.endsWith(`.${domain}`)) return name;
    }
    return host;
  } catch {
    return "";
  }
}

export function createJob(raw: JobInput = {}, now: string = new Date().toISOString()): Job {
  const url = clean(raw.url);
  if (!url) throw new Error("Job URL is required");
  return {
    id: clean(raw.id) || normalizeUrl(url),
    title: isUnknown(raw.title) ? "Untitled role" : clean(raw.title),
    company: isUnknown(raw.company) ? "" : clean(raw.company),
    location: isUnknown(raw.location) ? "" : clean(raw.location),
    salary: isUnknown(raw.salary) ? "" : clean(raw.salary),
    deadline: clean(raw.deadline),
    description: typeof raw.description === "string" ? raw.description.trim().slice(0, 20000) : "",
    url,
    source: clean(raw.source) || clean(raw.platform) || sourceFromUrl(url),
    status: isStatus(raw.status) ? raw.status : "saved",
    notes: typeof raw.notes === "string" ? raw.notes : "",
    tags: normalizeTags(raw.tags),
    savedAt: clean(raw.savedAt) || now,
    updatedAt: clean(raw.updatedAt) || now,
  };
}

export function normalizeTags(tags: unknown): string[] {
  const list: unknown[] = Array.isArray(tags) ? tags : String(tags ?? "").split(",");
  return [...new Set(list.map((tag) => clean(String(tag)).toLowerCase()).filter(Boolean))].slice(
    0,
    20,
  );
}

const normText = (value: unknown): string =>
  clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Duplicate = same normalised URL, or same title+company (both non-empty). */
export function findDuplicate(
  jobs: Job[],
  candidate: Pick<JobInput, "url" | "title" | "company">,
): Job | null {
  const candUrl = normalizeUrl(candidate.url ?? "");
  const candTitle = normText(candidate.title);
  const candCompany = normText(candidate.company);
  return (
    jobs.find((job) => {
      if (candUrl && normalizeUrl(job.url) === candUrl) return true;
      return Boolean(
        candTitle &&
        candCompany &&
        normText(job.title) === candTitle &&
        normText(job.company) === candCompany,
      );
    }) ?? null
  );
}

/** Merge incoming extraction into existing, never overwriting with blanks/"Unknown". */
export function mergeJob(
  existing: Job,
  incoming: JobInput,
  now: string = new Date().toISOString(),
): Job {
  const pick = (next: unknown, prev: string): string =>
    isUnknown(next) ? prev || "" : clean(next);
  return {
    ...existing,
    title: pick(incoming.title, existing.title) || "Untitled role",
    company: pick(incoming.company, existing.company),
    location: pick(incoming.location, existing.location),
    salary: pick(incoming.salary, existing.salary),
    deadline: pick(incoming.deadline, existing.deadline),
    description:
      typeof incoming.description === "string" && incoming.description.trim()
        ? incoming.description.trim().slice(0, 20000)
        : existing.description || "",
    source: pick(incoming.source ?? incoming.platform, existing.source),
    status: isStatus(incoming.status) ? incoming.status : existing.status,
    notes: typeof incoming.notes === "string" ? incoming.notes : existing.notes || "",
    tags: incoming.tags !== undefined ? normalizeTags(incoming.tags) : existing.tags || [],
    savedAt: existing.savedAt || now,
    updatedAt: now,
  };
}

export function applyUpdate(
  existing: Job,
  updates: JobUpdate,
  now: string = new Date().toISOString(),
): Job {
  const merged = mergeJob(existing, { ...updates, title: updates.title ?? existing.title }, now);
  // Explicit edits may clear fields — mergeJob's blank-protection must not block that.
  for (const field of ["company", "location", "salary", "deadline"] as const) {
    if (updates[field] !== undefined) merged[field] = clean(updates[field]);
  }
  if (updates.title !== undefined && clean(updates.title)) merged.title = clean(updates.title);
  if (updates.url !== undefined && clean(updates.url)) merged.url = clean(updates.url);
  return merged;
}

export function filterJobs(jobs: Job[], options: FilterOptions = {}): Job[] {
  const { query = "", status = "all", sort = "newest" } = options;
  const q = normText(query);
  const out = jobs.filter((job) => {
    if (status !== "all" && job.status !== status) return false;
    if (!q) return true;
    const hay = normText(
      [job.title, job.company, job.location, job.source, job.notes, job.tags.join(" ")].join(" "),
    );
    return q.split(" ").every((word) => hay.includes(word));
  });
  const by: Record<SortKey, (a: Job, b: Job) => number> = {
    newest: (a, b) => b.savedAt.localeCompare(a.savedAt),
    oldest: (a, b) => a.savedAt.localeCompare(b.savedAt),
    title: (a, b) => a.title.localeCompare(b.title),
    company: (a, b) => a.company.localeCompare(b.company),
    deadline: (a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"),
  };
  return out.sort(by[sort]);
}

export function statusCounts(jobs: Job[]): StatusCounts {
  const counts = { total: jobs.length } as StatusCounts;
  for (const status of STATUSES) {
    counts[status] = jobs.filter((job) => job.status === status).length;
  }
  return counts;
}

const CSV_COLUMNS = [
  "title",
  "company",
  "location",
  "salary",
  "deadline",
  "status",
  "source",
  "tags",
  "notes",
  "url",
  "savedAt",
  "updatedAt",
] as const satisfies readonly (keyof Job)[];

function csvCell(value: string | string[]): string {
  let text = Array.isArray(value) ? value.join("; ") : String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // spreadsheet formula-injection guard
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV with UTF-8 BOM so Excel opens it cleanly. */
export function jobsToCsv(jobs: Job[]): string {
  const rows = [CSV_COLUMNS.join(",")];
  for (const job of jobs) rows.push(CSV_COLUMNS.map((column) => csvCell(job[column])).join(","));
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

export function jobsToJson(jobs: Job[]): string {
  return JSON.stringify(
    { app: "JobVault", version: 2, exportedAt: new Date().toISOString(), jobs },
    null,
    2,
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Parse an imported backup (JobVault JSON or a bare array). Throws on garbage. */
export function parseImportedJobs(text: string): Job[] {
  const data: unknown = JSON.parse(text);
  const list: unknown = Array.isArray(data) ? data : isRecord(data) ? data.jobs : undefined;
  if (!Array.isArray(list)) throw new Error("No jobs array found in that file.");
  return list
    .filter((job): job is Record<string, unknown> => isRecord(job) && Boolean(clean(job.url)))
    .map((job) => createJob(job, clean(job.savedAt) || new Date().toISOString()));
}

/** Merge imported jobs into existing; returns counts of added/skipped. */
export function importJobs(existing: Job[], imported: Job[]): ImportResult {
  const jobs = [...existing];
  let added = 0;
  let skipped = 0;
  for (const job of imported) {
    if (findDuplicate(jobs, job)) {
      skipped++;
      continue;
    }
    jobs.push(job);
    added++;
  }
  return { jobs, added, skipped };
}
