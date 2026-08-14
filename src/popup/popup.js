import { MESSAGE_TYPES, JOB_STATUS } from "../shared/messageTypes.js";

// STATE
// jobs      → jobs currently loaded from background
// activeFilter → which jobs we're currently displaying

const state = {
  jobs: [],
  activeFilter: "all",
};

// CONTROLLER

// The controller handles:
// - user actions
// - communication with background
// - updating state
// - telling the view to re-render

const controller = {
  async init() {
    await this.loadJobs();
    view.render(state);
    this.bindEvents();
  },

  async loadJobs() {
    try {
      const response = await chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.LIST_SAVED_JOBS,
      });

      if (!response?.success) {
        this.showMessage(response?.error || "Failed to load jobs.", "error");
        return;
      }

      state.jobs = response.jobs || [];
    } catch (err) {
      this.showMessage(err.message || "Failed to load jobs.", "error");
    }
  },

  async saveJob() {
    try {
      this.showMessage("Saving job...", "loading");

      const response = await chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.SAVE_CURRENT_JOB,
      });

      if (!response?.success) {
        this.showMessage(response?.error || "Failed to save job.", "error");
        return;
      }

      if (response.wasDuplicate) {
        this.showMessage("Job already saved — information updated.", "info");
      } else {
        this.showMessage("Job saved successfully.", "success");
      }

      await this.loadJobs();
      view.render(state);
    } catch (err) {
      this.showMessage(err.message || "Something went wrong.", "error");
    }
  },

  async deleteJob(id) {
    try {
      const response = await chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.DELETE_JOB,
        payload: {
          id,
        },
      });

      if (!response?.success) {
        this.showMessage(response?.error || "Failed to delete job.", "error");
        return;
      }

      this.showMessage("Job deleted.", "success");

      await this.loadJobs();
      view.render(state);
    } catch (err) {
      this.showMessage(err.message || "Failed to delete job.", "error");
    }
  },

  async updateStatus(id, status) {
    try {
      const response = await chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.UPDATE_JOB_METADATA,
        payload: {
          id,
          status,
        },
      });

      if (!response?.success) {
        this.showMessage(
          response?.error || "Failed to update status.",
          "error",
        );
        return;
      }

      await this.loadJobs();
      view.render(state);

      this.showMessage("Job status updated.", "success");
    } catch (err) {
      this.showMessage(err.message || "Failed to update status.", "error");
    }
  },

  // Change the currently selected filter.

  setFilter(filter) {
    state.activeFilter = filter;
    view.render(state);
  },

  // Show a message to the user.
  showMessage(message, type = "info") {
    const messageElement = document.getElementById("message");

    messageElement.textContent = message;
    messageElement.className = `message ${type}`;
  },

  // Attach all UI event listeners.

  bindEvents() {
    document.getElementById("btnSave").addEventListener("click", () => {
      this.saveJob();
    });

    document.getElementById("filters").addEventListener("click", (event) => {
      // Make sure the clicked element is a filter chip.

      if (!event.target.classList.contains("filter-chip")) {
        return;
      }

      const filter = event.target.dataset.filter;
      this.setFilter(filter);
    });

    // ─── Job list actions

    document.getElementById("jobsList").addEventListener("click", (event) => {
      const id = event.target.closest("[data-id]")?.dataset.id;
      if (!id) return;

      if (event.target.classList.contains("btn-delete")) {
        this.deleteJob(id);
      }
    });

    // ─── Status changes

    document.getElementById("jobsList").addEventListener("change", (event) => {
      if (!event.target.classList.contains("status-select")) {
        return;
      }

      const id = event.target.closest("[data-id]")?.dataset.id;

      const status = event.target.value;

      if (!id) {
        return;
      }

      this.updateStatus(id, status);
    });
  },
};

// VIEW

// The view is responsible ONLY for rendering state into the DOM.
// It does not:
// - call chrome.runtime
// - access storage
// - save jobs
// - delete jobs

const view = {
  render(state) {
    const filtered =
      state.activeFilter === "all"
        ? state.jobs
        : state.jobs.filter((job) => job.status === state.activeFilter);

    // Render each part of the UI.

    this.renderJobs(filtered);
    this.renderCount(state.jobs.length);
    this.renderFilters(state.activeFilter);
  },

  // Render the actual job cards.

  renderJobs(jobs) {
    const list = document.getElementById("jobsList");
    const empty = document.getElementById("emptyState");

    if (jobs.length === 0) {
      list.innerHTML = "";
      empty.classList.remove("hidden");
      return;
    }

    empty.classList.add("hidden");

    list.innerHTML = jobs
      .map(
        (job) => `
        <li class="job-card" data-id="${job.id}">

          <div class="job-header">

            <h3 class="job-title">
              ${job.title}
            </h3>

            <button class="btn-delete">
              ✕
            </button>

          </div>

          <p class="job-company">
            ${job.company}
          </p>

          <p class="job-location">
            ${job.location}
          </p>

          <div class="job-footer">

            <select class="status-select">

              ${Object.values(JOB_STATUS)
                .map(
                  (status) => `
                  <option
                    value="${status}"
                    ${job.status === status ? "selected" : ""}
                  >
                    ${status}
                  </option>
                `,
                )
                .join("")}

            </select>

            <a
              href="${job.url}"
              target="_blank"
              class="job-link"
            >
              View →
            </a>

          </div>

        </li>
      `,
      )
      .join("");
  },

  // Display total number of saved jobs.

  renderCount(count) {
    const countElement = document.querySelector(".job-count");

    countElement.textContent = `${count} job${count !== 1 ? "s" : ""}`;
  },
  // Highlight the currently active filter.

  renderFilters(activeFilter) {
    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.filter === activeFilter);
    });
  },
};

// Initialize the popup.
controller.init();
