// chrome.storage.local repository. Same key as the original build
// ("jobvault_jobs") so previously saved jobs carry over.
import { applyUpdate, createJob, findDuplicate, mergeJob } from "./jobs";
import type { Job, JobInput, JobUpdate, SaveJobResult } from "./types";

const JOBS_KEY = "jobvault_jobs";
const SCHEMA_KEY = "jobvault_schema";
const SCHEMA_VERSION = 2;

let writeQueue: Promise<unknown> = Promise.resolve();
const serialise = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = writeQueue.then(fn, fn);
  writeQueue = run.catch(() => undefined);
  return run;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export async function getAllJobs(): Promise<Job[]> {
  const data = await chrome.storage.local.get([JOBS_KEY, SCHEMA_KEY]);
  const raw: unknown[] = Array.isArray(data[JOBS_KEY]) ? data[JOBS_KEY] : [];
  // Migrate/normalise old records (platform -> source, missing fields).
  const jobs = raw
    .filter((job): job is Record<string, unknown> => isRecord(job) && Boolean(job.url))
    .map((job): Job | null => {
      try {
        const created = createJob(job, typeof job.savedAt === "string" ? job.savedAt : undefined);
        return {
          ...created,
          id: typeof job.id === "string" && job.id ? job.id : created.id,
          status: created.status,
          notes: typeof job.notes === "string" ? job.notes : "",
          tags: Array.isArray(job.tags) ? created.tags : [],
        };
      } catch {
        return null;
      }
    })
    .filter((job): job is Job => job !== null);
  if (data[SCHEMA_KEY] !== SCHEMA_VERSION) {
    await chrome.storage.local.set({ [JOBS_KEY]: jobs, [SCHEMA_KEY]: SCHEMA_VERSION });
  }
  return jobs;
}

async function writeAll(jobs: Job[]): Promise<void> {
  await chrome.storage.local.set({ [JOBS_KEY]: jobs, [SCHEMA_KEY]: SCHEMA_VERSION });
}

/** Save extracted/manual job. */
export function saveJob(raw: JobInput): Promise<SaveJobResult> {
  return serialise(async () => {
    const jobs = await getAllJobs();
    const existing = findDuplicate(jobs, raw);
    if (existing) {
      const merged = mergeJob(existing, raw);
      await writeAll(jobs.map((job) => (job.id === existing.id ? merged : job)));
      return { job: merged, wasDuplicate: true };
    }
    const job = createJob(raw);
    await writeAll([job, ...jobs]);
    return { job, wasDuplicate: false };
  });
}

export function updateJob(id: string, updates: JobUpdate): Promise<Job | null> {
  return serialise(async () => {
    const jobs = await getAllJobs();
    const existing = jobs.find((job) => job.id === id);
    if (!existing) return null;
    const updated = applyUpdate(existing, updates);
    await writeAll(jobs.map((job) => (job.id === id ? updated : job)));
    return updated;
  });
}

export function deleteJob(id: string): Promise<boolean> {
  return serialise(async () => {
    const jobs = await getAllJobs();
    const next = jobs.filter((job) => job.id !== id);
    if (next.length === jobs.length) return false;
    await writeAll(next);
    return true;
  });
}

export function replaceAllJobs(jobs: Job[]): Promise<void> {
  return serialise(() => writeAll(jobs));
}
