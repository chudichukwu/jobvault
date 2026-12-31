import { describe, expect, test } from "vitest";
import {
  normalizeUrl,
  createJob,
  findDuplicate,
  mergeJob,
  applyUpdate,
  filterJobs,
  statusCounts,
  jobsToCsv,
  jobsToJson,
  parseImportedJobs,
  importJobs,
  sourceFromUrl,
} from "../src/lib/jobs";
import { extractJobFromPage } from "../src/lib/extractor";

test("normalizeUrl strips tracking, fragment, trailing slash", () => {
  expect(normalizeUrl("https://www.linkedin.com/jobs/view/123/?utm_source=x&trk=y#apply")).toBe(
    "https://www.linkedin.com/jobs/view/123",
  );
  expect(normalizeUrl("https://indeed.com/viewjob?jk=abc&from=serp")).toBe(
    "https://indeed.com/viewjob?jk=abc&from=serp",
  ); // job-id params kept
});

test("createJob cleans Unknowns and derives source", () => {
  const job = createJob({
    url: "https://www.linkedin.com/jobs/view/1",
    title: " Data  Analyst ",
    company: "Unknown",
    location: "Unknown",
  });
  expect(job.title).toBe("Data Analyst");
  expect(job.company).toBe("");
  expect(job.source).toBe("LinkedIn");
  expect(job.status).toBe("saved");
  expect(() => createJob({ title: "x" })).toThrow(/URL is required/);
});

test("duplicate by URL and by title+company", () => {
  const jobs = [
    createJob({ url: "https://a.com/job/1?utm_x=1", title: "Analyst", company: "Acme" }),
  ];
  expect(
    findDuplicate(jobs, { url: "https://a.com/job/1", title: "Other", company: "Else" }),
  ).toBeTruthy();
  expect(
    findDuplicate(jobs, { url: "https://b.com/9", title: "analyst", company: "ACME " }),
  ).toBeTruthy();
  expect(
    findDuplicate(jobs, { url: "https://b.com/9", title: "Analyst", company: "Other" }),
  ).toBeNull();
});

test("merge never overwrites with Unknown/blank, preserves notes+status", () => {
  const existing = createJob({
    url: "https://a.com/1",
    title: "Analyst",
    company: "Acme",
    location: "Lagos",
    status: "applied",
    notes: "sent CV",
  });
  const merged = mergeJob(existing, { title: "Analyst", company: "Unknown", location: "" });
  expect(merged.company).toBe("Acme");
  expect(merged.location).toBe("Lagos");
  expect(merged.status).toBe("applied");
  expect(merged.notes).toBe("sent CV");
});

test("applyUpdate can explicitly clear fields", () => {
  const job = createJob({ url: "https://a.com/1", title: "Analyst", salary: "₦500k" });
  expect(applyUpdate(job, { salary: "" }).salary).toBe("");
  expect(applyUpdate(job, { status: "interview" }).status).toBe("interview");
});

test("filter, search, sort, counts", () => {
  const jobs = [
    createJob(
      { url: "https://a.com/1", title: "Data Analyst", company: "Acme", tags: "sql, remote" },
      "2026-12-01T00:00:00Z",
    ),
    createJob(
      { url: "https://a.com/2", title: "Designer", company: "Beta", status: "applied" },
      "2026-12-02T00:00:00Z",
    ),
  ];
  expect(filterJobs(jobs, { query: "sql" }).length).toBe(1);
  expect(filterJobs(jobs, { status: "applied" })[0]?.title).toBe("Designer");
  expect(filterJobs(jobs, { sort: "newest" })[0]?.title).toBe("Designer");
  expect(statusCounts(jobs)).toEqual({
    total: 2,
    saved: 1,
    applied: 1,
    interview: 0,
    offer: 0,
    rejected: 0,
  });
});

test("CSV quoting, BOM, formula-injection guard", () => {
  const csv = jobsToCsv([
    createJob({
      url: "https://a.com/1",
      title: '=HYPERLINK("x")',
      company: 'Acme, "Inc"',
      notes: "line1\nline2",
    }),
  ]);
  expect(csv.startsWith("\uFEFFtitle,company,")).toBeTruthy();
  expect(csv.includes(`"'=HYPERLINK(""x"")"`)).toBeTruthy();
  expect(csv.includes(`"Acme, ""Inc"""`)).toBeTruthy();
});

test("JSON export/import round-trip + dedupe on import", () => {
  const jobs = [createJob({ url: "https://a.com/1", title: "Analyst", company: "Acme" })];
  const parsed = parseImportedJobs(jobsToJson(jobs));
  expect(parsed.length).toBe(1);
  const result = importJobs(jobs, [
    ...parsed,
    createJob({ url: "https://a.com/2", title: "Designer", company: "Beta" }),
  ]);
  expect(result.added).toBe(1);
  expect(result.skipped).toBe(1);
  expect(() => parseImportedJobs('{"nope":1}')).toThrow(/No jobs array/);
});

test("sourceFromUrl", () => {
  expect(sourceFromUrl("https://ng.indeed.com/viewjob?jk=1")).toBe("Indeed");
  expect(sourceFromUrl("https://careers.acme.com/jobs/1")).toBe("careers.acme.com");
});

// --- extractor with a stub document ---
interface StubOptions {
  ldJson?: unknown;
  selectors?: Record<string, string>;
  metas?: Record<string, string>;
  title?: string;
  body?: string;
}

function stubDoc({
  ldJson = null,
  selectors = {},
  metas = {},
  title = "",
  body = "",
}: StubOptions = {}): Document {
  const el = (textContent: string) => ({
    innerText: textContent,
    textContent,
    getAttribute: (n: string) => (n === "content" ? textContent : null),
  });
  return {
    title,
    body: { innerText: body },
    querySelector(sel: string) {
      if (selectors[sel]) return el(selectors[sel]);
      const m = sel.match(/meta\[(?:property|name)="([^"]+)"/);
      const metaName = m?.[1];
      if (metaName && metas[metaName]) return el(metas[metaName]);
      return null;
    },
    querySelectorAll(sel: string) {
      return sel.includes("ld+json") && ldJson ? [{ textContent: JSON.stringify(ldJson) }] : [];
    },
  } as unknown as Document;
}

test("extractor prefers JSON-LD JobPosting", () => {
  const doc = stubDoc({
    ldJson: {
      "@type": "JobPosting",
      title: "Junior Data Analyst",
      hiringOrganization: { name: "Acme Ltd" },
      jobLocation: { address: { addressLocality: "Lagos", addressCountry: "Nigeria" } },
      baseSalary: {
        currency: "NGN",
        value: { minValue: 400000, maxValue: 600000, unitText: "MONTH" },
      },
      validThrough: "2027-01-15T23:59:59",
      description: "<p>Analyse <b>data</b>.</p><p>SQL required.</p>",
    },
  });
  const job = extractJobFromPage(doc, "https://careers.acme.com/jobs/1");
  expect(job.title).toBe("Junior Data Analyst");
  expect(job.company).toBe("Acme Ltd");
  expect(job.location).toBe("Lagos, Nigeria");
  expect(job.salary).toBe("NGN 400000–600000 / month");
  expect(job.deadline).toBe("2027-01-15");
  expect(job.description).toMatch(/Analyse data\./);
});

test("extractor falls back to DOM + salary/deadline regex", () => {
  const doc = stubDoc({
    selectors: { h1: "Data Analyst", ".company": "Beta Co" },
    body: "Pay: ₦450,000 per month. Application deadline: January 20, 2027. Apply now!",
  });
  const job = extractJobFromPage(doc, "https://example.com/job");
  expect(job.title).toBe("Data Analyst");
  expect(job.company).toBe("Beta Co");
  expect(job.salary).toMatch(/₦450,000/);
  expect(job.deadline).toBe("2027-01-20");
});

test("extractor splits 'Role at Company' page titles", () => {
  const doc = stubDoc({ title: "Data Analyst at Acme | LinkedIn" });
  const job = extractJobFromPage(doc, "https://www.linkedin.com/jobs/view/1");
  expect(job.title).toBe("Data Analyst");
  expect(job.company).toBe("Acme");
});

describe("extractor serialisation (chrome.scripting func injection)", () => {
  test("function survives toString + eval with no closure references", () => {
    // Chrome serialises the func and re-evaluates it in the page; simulate that.
    const revived = eval(`(${extractJobFromPage.toString()})`) as typeof extractJobFromPage;
    const doc = stubDoc({ selectors: { h1: "Data Analyst", ".company": "Beta Co" } });
    const job = revived(doc, "https://example.com/job");
    expect(job.title).toBe("Data Analyst");
    expect(job.company).toBe("Beta Co");
  });
});
