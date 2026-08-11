// background/index.js
// Responsibility: Coordinates messages between the popup, content scripts, and the jobs repository.

import { MESSAGE_TYPES } from "../shared/messageTypes.js";

import {
  getAllJobs,
  saveJob,
  updateJobById,
  deleteJobById,
} from "../storage/jobsRepository.js";

import { validateJobUpdate } from "../domain/jobModel.js";

// ─── Message Router ─────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case MESSAGE_TYPES.SAVE_CURRENT_JOB:
      handleSaveJob(sendResponse);
      break;

    case MESSAGE_TYPES.LIST_SAVED_JOBS:
      handleListJobs(sendResponse);
      break;

    case MESSAGE_TYPES.UPDATE_JOB_METADATA:
      handleUpdateJob(message.payload, sendResponse);
      break;

    case MESSAGE_TYPES.DELETE_JOB:
      handleDeleteJob(message.payload, sendResponse);
      break;

    default:
      sendResponse({
        success: false,
        error: "Unknown message type",
      });
  }

  // Keep the message channel open for async responses.
  return true;
});

// ─── Save Job ───────────────────────────────────────────────────

// Save the job from the currently active browser tab.
const handleSaveJob = async (sendResponse) => {
  try {
    // Find the active tab.
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab?.id) {
      sendResponse({
        success: false,
        error: "No active tab found",
      });
      return;
    }

    // Ask the content script to extract the job.
    chrome.tabs.sendMessage(
      tab.id,
      {
        type: MESSAGE_TYPES.EXTRACT_JOB,
      },
      async (extraction) => {
        try {
          // Check for Chrome messaging errors.
          if (chrome.runtime.lastError) {
            sendResponse({
              success: false,
              error: chrome.runtime.lastError.message,
            });
            return;
          }

          // Check whether extraction succeeded.
          if (!extraction?.success) {
            sendResponse({
              success: false,
              error: extraction?.error || "Job extraction failed",
            });
            return;
          }

          // Save the extracted job.
          const result = await saveJob(extraction.data);

          // Respond to the popup.
          sendResponse({
            success: true,
            job: result.job,
            wasDuplicate: result.wasDuplicate,
          });
        } catch (err) {
          sendResponse({
            success: false,
            error: err.message,
          });
        }
      },
    );
  } catch (err) {
    sendResponse({
      success: false,
      error: err.message,
    });
  }
};

// List Jobs
// Return all saved jobs.
const handleListJobs = async (sendResponse) => {
  try {
    const jobs = await getAllJobs();

    sendResponse({
      success: true,
      jobs,
    });
  } catch (err) {
    sendResponse({
      success: false,
      error: err.message,
    });
  }
};

// Update Job
// Update metadata on an existing job.
const handleUpdateJob = async (payload, sendResponse) => {
  try {
    if (!validateJobUpdate(payload)) {
      sendResponse({
        success: false,
        error: "Job ID is required",
      });
      return;
    }

    const updatedJob = await updateJobById(payload.id, payload);

    // Job doesn't exist.
    if (!updatedJob) {
      sendResponse({
        success: false,
        error: "Job not found",
      });
      return;
    }

    sendResponse({
      success: true,
      job: updatedJob,
    });
  } catch (err) {
    sendResponse({
      success: false,
      error: err.message,
    });
  }
};

// ─── Delete Job ────────────────────────────────────────────────
// Delete an existing job.
const handleDeleteJob = async (payload, sendResponse) => {
  try {
    if (!payload?.id) {
      sendResponse({
        success: false,
        error: "Job ID is required",
      });
      return;
    }

    const wasDeleted = await deleteJobById(payload.id);
    // Job doesn't exist.
    if (!wasDeleted) {
      sendResponse({
        success: false,
        error: "Job not found",
      });
      return;
    }

    sendResponse({
      success: true,
    });
  } catch (err) {
    sendResponse({
      success: false,
      error: err.message,
    });
  }
};
