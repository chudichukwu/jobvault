import { byId, errorMessage, inputById, showMessage, textareaById } from "../lib/dom";
import { extractFromTab } from "../lib/extractor";
import { findDuplicate, STATUS_LABELS, type ExtractedJob, type Job } from "../lib/jobs";
import { getAllJobs, saveJob } from "../lib/storage";

let extracted: Partial<ExtractedJob> = {};

function renderRecent(jobs: Job[]): void {
  byId("count").textContent = `${jobs.length} job${jobs.length === 1 ? "" : "s"} saved`;
  byId("empty").hidden = jobs.length > 0;
  byId<HTMLUListElement>("recent").replaceChildren(
    ...jobs.slice(0, 5).map((job) => {
      const li = document.createElement("li");
      const left = document.createElement("div");
      const title = document.createElement("div");
      title.className = "t";
      title.textContent = job.title;
      const sub = document.createElement("div");
      sub.className = "muted small";
      sub.textContent = [job.company, job.location].filter(Boolean).join(" · ");
      left.append(title, sub);
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.dataset.status = job.status;
      badge.textContent = STATUS_LABELS[job.status];
      li.append(left, badge);
      return li;
    }),
  );
}

async function init(): Promise<void> {
  const jobs = await getAllJobs();
  renderRecent(jobs);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const fallback: Partial<ExtractedJob> = { url: tab?.url ?? "", title: tab?.title ?? "" };
  try {
    if (!tab?.id || !/^https?:/.test(tab.url ?? "")) throw new Error("not a web page");
    extracted = await extractFromTab(tab.id);
    byId("extractState").textContent =
      "Extracted from this page — check it, edit anything, then save.";
  } catch {
    extracted = fallback;
    byId("extractState").textContent =
      "Couldn't auto-read this page (some sites block it). Fill in the details manually — the link is already captured.";
  }
  inputById("fTitle").value = extracted.title ?? "";
  inputById("fCompany").value = extracted.company ?? "";
  inputById("fLocation").value = extracted.location ?? "";
  inputById("fSalary").value = extracted.salary ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(extracted.deadline ?? "")) {
    inputById("fDeadline").value = extracted.deadline ?? "";
  }
  inputById("fUrl").value = extracted.url ?? fallback.url ?? "";

  const duplicate = findDuplicate(jobs, { ...extracted, url: inputById("fUrl").value });
  if (duplicate) {
    showMessage(
      `Already in your vault: “${duplicate.title}” (${STATUS_LABELS[duplicate.status]}). Saving again will update it, not duplicate it.`,
      "warn",
    );
    byId<HTMLButtonElement>("saveBtn").textContent = "Update saved job";
  }
}

byId<HTMLFormElement>("saveForm").addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    const button = byId<HTMLButtonElement>("saveBtn");
    button.disabled = true;
    try {
      const { job, wasDuplicate } = await saveJob({
        ...extracted,
        title: inputById("fTitle").value,
        company: inputById("fCompany").value,
        location: inputById("fLocation").value,
        salary: inputById("fSalary").value,
        deadline: inputById("fDeadline").value,
        tags: inputById("fTags").value,
        notes: textareaById("fNotes").value,
        url: inputById("fUrl").value,
      });
      showMessage(
        wasDuplicate
          ? `Updated “${job.title}” in your vault.`
          : `Saved “${job.title}” to your vault.`,
      );
      renderRecent(await getAllJobs());
    } catch (error) {
      showMessage(errorMessage(error) || "Couldn't save that job.", "error");
    } finally {
      button.disabled = false;
    }
  })();
});

byId("openDashboard").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});

init().catch((error: unknown) => showMessage(errorMessage(error), "error"));
