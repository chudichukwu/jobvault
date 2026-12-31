import type { ExtractedJob } from "./types";

// Self-contained page extractor. IMPORTANT: this function is serialised by
// chrome.scripting.executeScript({ func }) and run in the page, so at runtime
// it must not reference anything outside its own body (types are erased).
// Defaults make it work both injected (no args) and unit-tested with a stub.
export function extractJobFromPage(
  doc: Document = document,
  href: string = location.href,
): ExtractedJob {
  const text = (el: Element | null | undefined): string =>
    ((el as HTMLElement | null)?.innerText || el?.textContent || "").trim().replace(/\s+/g, " ");
  const first = (selectors: string[]): string => {
    for (const sel of selectors) {
      try {
        const value = text(doc.querySelector(sel));
        if (value) return value;
      } catch {
        /* invalid selector on some pages — keep going */
      }
    }
    return "";
  };
  const meta = (names: string[]): string => {
    for (const name of names) {
      const el = doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
      const value = el?.getAttribute("content")?.trim();
      if (value) return value;
    }
    return "";
  };
  const stripHtml = (html: unknown): string =>
    String(html ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|li|div|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/[ \t]+/g, " ")
      .replace(/ ([.,;:!?])/g, "$1")
      .replace(/\n\s*\n+/g, "\n\n")
      .trim();
  const rec = (value: unknown): Record<string, unknown> =>
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const str = (value: unknown): string =>
    typeof value === "string" || typeof value === "number" ? String(value) : "";

  const job: ExtractedJob = {
    url: href,
    title: "",
    company: "",
    location: "",
    salary: "",
    deadline: "",
    description: "",
    source: "",
  };
  try {
    job.source = new URL(href).hostname.replace(/^www\./, "");
  } catch {
    /* keep "" */
  }

  // 1) JSON-LD JobPosting — the most reliable source when present.
  const scripts = doc.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    try {
      const parsed: unknown = JSON.parse(script.textContent ?? "");
      const nodes: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(rec(parsed)["@graph"])
          ? (rec(parsed)["@graph"] as unknown[])
          : [parsed];
      const posting = nodes.map(rec).find((node) => {
        const type = node["@type"];
        return type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"));
      });
      if (!posting) continue;
      job.title = str(posting.title);
      job.company = str(rec(posting.hiringOrganization).name);
      const locRaw = Array.isArray(posting.jobLocation)
        ? posting.jobLocation[0]
        : posting.jobLocation;
      const addr = rec(rec(locRaw).address);
      const country = rec(addr.addressCountry).name ?? addr.addressCountry;
      job.location =
        [addr.addressLocality, addr.addressRegion, country].map(str).filter(Boolean).join(", ") ||
        (posting.jobLocationType === "TELECOMMUTE" ? "Remote" : "");
      const sal = rec(posting.baseSalary);
      if (posting.baseSalary) {
        const value = rec(sal.value);
        const amount =
          value.minValue && value.maxValue
            ? `${str(value.minValue)}–${str(value.maxValue)}`
            : str(value.value || value.minValue || value.maxValue);
        if (amount) {
          job.salary =
            `${str(sal.currency)} ${amount}${value.unitText ? ` / ${str(value.unitText).toLowerCase()}` : ""}`.trim();
        }
      }
      if (posting.validThrough) job.deadline = str(posting.validThrough).slice(0, 10);
      if (posting.description) job.description = stripHtml(posting.description);
      if (job.title) break;
    } catch {
      /* malformed JSON-LD — fall through to DOM heuristics */
    }
  }

  // 2) Site-aware selectors (LinkedIn / Indeed), then generic heuristics.
  if (!job.title)
    job.title = first([
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title",
      ".jobsearch-JobInfoHeader-title",
      "[data-testid='jobsearch-JobInfoHeader-title']",
      "h1",
    ]);
  if (!job.company)
    job.company = first([
      ".job-details-jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__company-name",
      "[data-testid='inlineHeader-companyName'] a",
      "[data-testid='inlineHeader-companyName']",
      ".jobsearch-CompanyInfoContainer a",
      "[itemprop='hiringOrganization'] [itemprop='name']",
      "[class*='company-name' i]",
      "[class*='companyName' i]",
      ".company",
    ]);
  if (!job.location)
    job.location = first([
      ".job-details-jobs-unified-top-card__primary-description-container .tvm__text",
      ".jobs-unified-top-card__bullet",
      "[data-testid='inlineHeader-companyLocation']",
      "[data-testid='job-location']",
      "[itemprop='jobLocation']",
      "[class*='job-location' i]",
      "[class*='location' i]",
    ]);
  if (!job.description) {
    const descEl = [
      ".jobs-description__content",
      "#jobDescriptionText",
      "[data-testid='jobDescriptionText']",
      "[class*='job-description' i]",
      "[class*='jobDescription' i]",
      "article",
      "main",
    ]
      .map((sel) => {
        try {
          return doc.querySelector(sel);
        } catch {
          return null;
        }
      })
      .find((el) => text(el).length > 200);
    if (descEl)
      job.description = ((descEl as HTMLElement).innerText || descEl.textContent || "")
        .trim()
        .slice(0, 20000);
  }

  // 3) OpenGraph / meta fallbacks.
  if (!job.title) job.title = meta(["og:title", "twitter:title"]) || doc.title || "";
  if (!job.description) job.description = meta(["og:description", "description"]);
  // Page titles often look like "Role at Company | Site" — split if company missing.
  if (!job.company && job.title) {
    const match = job.title.match(/^(.+?)\s+(?:at|@|-)\s+(.+?)(?:\s*[|·-]\s*[^|·-]+)?$/);
    if (match?.[1] && match[2] && match[2].length < 60) {
      job.title = match[1].trim();
      job.company = match[2].trim();
    }
  }
  job.title = job.title.replace(/\s*[|·]\s*(LinkedIn|Indeed|Glassdoor).*$/i, "").trim();

  // 4) Salary / deadline patterns in visible text.
  const bodyText = (doc.body?.innerText || "").slice(0, 60000);
  if (!job.salary) {
    const match = bodyText.match(
      /(?:₦|NGN|\$|£|€)\s?[\d,]+(?:\.\d+)?\s?(?:k|m)?(?:\s?[-–]\s?(?:₦|NGN|\$|£|€)?\s?[\d,]+(?:\.\d+)?\s?(?:k|m)?)?(?:\s?(?:per|\/)\s?(?:month|year|annum|hour|hr|mo|yr))?/i,
    );
    if (match && /\d/.test(match[0])) job.salary = match[0].trim();
  }
  if (!job.deadline) {
    const match = bodyText.match(
      /(?:deadline|closing date|apply by|valid through)[:\s]*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/i,
    );
    if (match?.[1]) {
      const parsed = new Date(match[1]);
      job.deadline = Number.isNaN(parsed.getTime()) ? match[1] : parsed.toISOString().slice(0, 10);
    }
  }
  if (job.location.length > 120) job.location = job.location.slice(0, 120);
  return job;
}

/** Inject the extractor into a tab. Requires activeTab (user gesture). */
export async function extractFromTab(tabId: number): Promise<ExtractedJob> {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: extractJobFromPage,
  });
  if (!result?.result) throw new Error("Couldn't read this page. Try the manual form below.");
  return result.result;
}
