import { byId, errorMessage, inputById, selectById, showMessage, textareaById } from "../lib/dom";
import {
  STATUSES,
  STATUS_LABELS,
  filterJobs,
  importJobs,
  jobsToCsv,
  jobsToJson,
  parseImportedJobs,
  statusCounts,
  type Job,
  type JobStatus,
  type SortKey,
} from "../lib/jobs";
import { deleteJob, getAllJobs, replaceAllJobs, saveJob, updateJob } from "../lib/storage";

let jobs: Job[] = [];
let editingId: string | null = null;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderStats(): void {
  const counts = statusCounts(jobs);
  const cards: { key: JobStatus | "total"; label: string; filter: JobStatus | "all" }[] = [
    { key: "total", label: "Total", filter: "all" },
    ...STATUSES.map((status) => ({
      key: status,
      label: STATUS_LABELS[status],
      filter: status,
    })),
  ];
  byId("stats").replaceChildren(
    ...cards.map(({ key, label, filter }) => {
      const button = element("button", "stat");
      button.type = "button";
      button.append(element("div", "n", String(counts[key])), element("div", "l", label));
      button.addEventListener("click", () => {
        selectById("statusFilter").value = filter;
        render();
      });
      return button;
    }),
  );
}

function jobCard(job: Job): HTMLElement {
  const card = element("article", "card");
  const head = element("div");
  head.append(element("h3", "", job.title));
  const meta = [job.company, job.location, job.salary, job.source].filter(Boolean).join(" · ");
  head.append(element("div", "meta", meta || "—"));
  const dates = [
    `Saved ${job.savedAt.slice(0, 10)}`,
    job.deadline ? `Deadline ${job.deadline}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  head.append(element("div", "meta", dates));
  card.append(head);

  if (job.tags.length) {
    const tags = element("div");
    tags.append(...job.tags.map((tag) => element("span", "tag", tag)));
    card.append(tags);
  }
  if (job.notes) card.append(element("p", "notes", job.notes));
  if (job.description) {
    const details = element("details");
    details.append(element("summary", "", "Job description"), element("p", "", job.description));
    card.append(details);
  }

  const foot = element("div", "foot");
  const badge = element("span", "badge", STATUS_LABELS[job.status]);
  badge.dataset.status = job.status;
  const statusSelect = document.createElement("select");
  statusSelect.setAttribute("aria-label", `Status for ${job.title}`);
  for (const status of STATUSES) {
    const option = element("option", "", STATUS_LABELS[status]);
    option.value = status;
    option.selected = status === job.status;
    statusSelect.append(option);
  }
  statusSelect.addEventListener("change", () => {
    void (async () => {
      const status = statusSelect.value as JobStatus;
      await updateJob(job.id, { status });
      await reload(`Moved “${job.title}” to ${STATUS_LABELS[status]}.`);
    })();
  });

  const open = element("a", "", "Open ↗");
  open.href = job.url;
  open.target = "_blank";
  open.rel = "noopener noreferrer";

  const edit = element("button", "", "Edit");
  edit.type = "button";
  edit.addEventListener("click", () => openEditor(job));

  const del = element("button", "danger", "Delete");
  del.type = "button";
  del.addEventListener("click", () => {
    void (async () => {
      if (!confirm(`Delete “${job.title}” from JobVault?`)) return;
      await deleteJob(job.id);
      await reload(`Deleted “${job.title}”.`);
    })();
  });

  foot.append(badge, statusSelect, open, edit, del);
  card.append(foot);
  return card;
}

function render(): void {
  renderStats();
  const visible = filterJobs(jobs, {
    query: inputById("search").value,
    status: selectById("statusFilter").value as JobStatus | "all",
    sort: selectById("sort").value as SortKey,
  });
  byId("jobs").replaceChildren(...visible.map(jobCard));
  const empty = byId("empty");
  empty.hidden = visible.length > 0;
  empty.textContent =
    jobs.length === 0
      ? "No jobs saved yet. Open a job listing, click the JobVault icon, and save it — or add one manually."
      : "No jobs match that search/filter.";
}

async function reload(message?: string): Promise<void> {
  jobs = await getAllJobs();
  render();
  if (message) showMessage(message);
}

function openEditor(job: Job | null = null): void {
  editingId = job?.id ?? null;
  byId("editHeading").textContent = job ? "Edit job" : "Add job manually";
  inputById("eTitle").value = job?.title ?? "";
  inputById("eCompany").value = job?.company ?? "";
  inputById("eLocation").value = job?.location ?? "";
  inputById("eSalary").value = job?.salary ?? "";
  inputById("eDeadline").value = /^\d{4}-\d{2}-\d{2}$/.test(job?.deadline ?? "")
    ? (job?.deadline ?? "")
    : "";
  inputById("eUrl").value = job?.url ?? "";
  selectById("eStatus").value = job?.status ?? "saved";
  inputById("eTags").value = (job?.tags ?? []).join(", ");
  textareaById("eNotes").value = job?.notes ?? "";
  byId<HTMLDialogElement>("editDialog").showModal();
}

byId<HTMLFormElement>("editForm").addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    const data = {
      title: inputById("eTitle").value,
      company: inputById("eCompany").value,
      location: inputById("eLocation").value,
      salary: inputById("eSalary").value,
      deadline: inputById("eDeadline").value,
      url: inputById("eUrl").value,
      status: selectById("eStatus").value as JobStatus,
      tags: inputById("eTags").value,
      notes: textareaById("eNotes").value,
    };
    try {
      if (editingId) {
        await updateJob(editingId, data);
        await reload("Job updated.");
      } else {
        const { wasDuplicate } = await saveJob(data);
        await reload(
          wasDuplicate ? "That job was already saved — updated it instead." : "Job added.",
        );
      }
      byId<HTMLDialogElement>("editDialog").close();
    } catch (error) {
      showMessage(errorMessage(error), "error");
    }
  })();
});
byId("cancelEdit").addEventListener("click", () => byId<HTMLDialogElement>("editDialog").close());
byId("addBtn").addEventListener("click", () => openEditor());

function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = (): string => new Date().toISOString().slice(0, 10);
byId("exportCsv").addEventListener("click", () =>
  download(`jobvault-${stamp()}.csv`, jobsToCsv(jobs), "text/csv;charset=utf-8"),
);
byId("exportJson").addEventListener("click", () =>
  download(`jobvault-backup-${stamp()}.json`, jobsToJson(jobs), "application/json"),
);

inputById("importFile").addEventListener("change", (event) => {
  void (async () => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const imported = parseImportedJobs(await file.text());
      const result = importJobs(jobs, imported);
      await replaceAllJobs(result.jobs);
      await reload(`Import done: ${result.added} added, ${result.skipped} duplicates skipped.`);
    } catch (error) {
      showMessage(`Import failed: ${errorMessage(error)}`, "error");
    }
  })();
});

for (const id of ["search", "statusFilter", "sort"]) {
  byId(id).addEventListener("input", render);
}

// Populate status selects, then load.
for (const status of STATUSES) {
  const filterOption = element("option", "", STATUS_LABELS[status]);
  filterOption.value = status;
  selectById("statusFilter").append(filterOption);
  const editOption = element("option", "", STATUS_LABELS[status]);
  editOption.value = status;
  selectById("eStatus").append(editOption);
}
reload().catch((error: unknown) => showMessage(errorMessage(error), "error"));
