export const STATUSES = ["saved", "applied", "interview", "offer", "rejected"] as const;

export type JobStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<JobStatus, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

export interface Job {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  deadline: string;
  description: string;
  url: string;
  source: string;
  status: JobStatus;
  notes: string;
  tags: string[];
  savedAt: string;
  updatedAt: string;
}

/** Loose input from extraction, manual forms, imports, or legacy storage. */
export interface JobInput {
  id?: unknown;
  title?: unknown;
  company?: unknown;
  location?: unknown;
  salary?: unknown;
  deadline?: unknown;
  description?: unknown;
  url?: unknown;
  source?: unknown;
  /** Legacy v1 field name for `source`. */
  platform?: unknown;
  status?: unknown;
  notes?: unknown;
  tags?: string | string[] | unknown;
  savedAt?: unknown;
  updatedAt?: unknown;
}

export type JobUpdate = Partial<
  Pick<
    Job,
    | "title"
    | "company"
    | "location"
    | "salary"
    | "deadline"
    | "description"
    | "url"
    | "source"
    | "status"
    | "notes"
  >
> & { tags?: string | string[] };

export interface ExtractedJob {
  url: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  deadline: string;
  description: string;
  source: string;
}

export interface SaveJobResult {
  job: Job;
  wasDuplicate: boolean;
}

export type SortKey = "newest" | "oldest" | "deadline" | "title" | "company";

export interface FilterOptions {
  query?: string;
  status?: JobStatus | "all";
  sort?: SortKey;
}

export type StatusCounts = Record<JobStatus, number> & { total: number };

export interface ImportResult {
  jobs: Job[];
  added: number;
  skipped: number;
}
