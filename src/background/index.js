// src/background/index.js
// MV3 service worker (type: \"module\" in manifest.json).
// Central router for SAVE_JOB / GET_JOBS / UPDATE_JOB / DELETE_JOB.

import * as jobsRepo from "../storage/jobsRepository.js";
import jobModel from "../domain/jobModel.js";
import messages from "../shared/messageTypes.js";

function makeError(message, code = "ERROR") {
  return { message: String(message || "Unknown error"), code };
}

async function getActiveTabId() {
  const tabs = await new Promise((resolve, reject) => {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError)
          return reject(chrome.runtime.lastError);
        resolve(tabs);
      });
    } catch (err) {
      reject(err);
    }
  });
  if (!tabs || tabs.length === 0) throw new Error("No active tab found");
  return tabs[0].id;
}

function sendToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    try {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        if (chrome.runtime && chrome.runtime.lastError)
          return reject(chrome.runtime.lastError);
        resolve(response);
      });
    } catch (err) {
      reject(err);
    }
  });
}

// Attempt extraction from the active tab. If content script isn't present, the send will fail.
// Caller may decide to inject a script (not done here) or surface a friendly error.
async function extractFromTab(tabId) {
  try {
    const resp = await sendToTab(tabId, { type: "EXTRACT_JOB" });
    return resp || null;
  } catch (err) {
    // Common chrome.runtime.lastError message when no receiver: \"Could not establish connection.\"
    throw new Error(
      "Content script unavailable in the active tab. Open a job listing page or refresh the page.",
    );
  }
}

// Centralized async message handler. Uses sendResponse via the classic callback pattern
// so must return true to indicate an async response will be provided.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (!message || !message.type) {
        return sendResponse({
          success: false,
          error: makeError("Invalid message"),
        });
      }

      switch (message.type) {
        case messages.SAVE_JOB: {
          // If popup provided raw extraction, use it; otherwise query active tab
          const raw = message.raw || null;
          const tabId = await getActiveTabId();
          const extraction = raw || (await extractFromTab(tabId));
          if (!extraction || !extraction.url) {
            return sendResponse({
              success: false,
              error: makeError("No job data extracted from page"),
            });
          }

          // Create normalized job and upsert (idempotent)
          const job = jobModel.createJobFromExtraction(extraction);
          const saved = await jobsRepo.upsert(job);
          return sendResponse({ success: true, job: saved });
        }

        case messages.GET_JOBS: {
          const jobs = await jobsRepo.list();
          return sendResponse({ success: true, jobs });
        }

        case messages.UPDATE_JOB: {
          const { id, patch } = message;
          if (!id || !patch)
            return sendResponse({
              success: false,
              error: makeError("id and patch required"),
            });
          const updated = await jobsRepo.update(id, patch);
          return sendResponse({ success: true, job: updated });
        }

        case messages.DELETE_JOB: {
          const { id } = message;
          if (!id)
            return sendResponse({
              success: false,
              error: makeError("id required"),
            });
          await jobsRepo.remove(id);
          return sendResponse({ success: true });
        }

        default:
          return sendResponse({
            success: false,
            error: makeError("Unknown message type", "UNKNOWN_MESSAGE"),
          });
      }
    } catch (err) {
      console.error("Background handler error:", err);
      return sendResponse({
        success: false,
        error: makeError(err.message || err, err.code || "EXCEPTION"),
      });
    }
  })();

  // Keep the message channel open for async response
  return true;
});
