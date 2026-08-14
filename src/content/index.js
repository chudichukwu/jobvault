import { MESSAGE_TYPES } from "../shared/messageTypes.js";
import { extractJobFromPage } from "./jobExtractor.js";

// Message Listener

// Remember: return true keeps the message channel open for an asynchronous response.

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case MESSAGE_TYPES.EXTRACT_JOB:
      handleExtractJob(sendResponse);
      break;

    default:
      // You don't necessarily need to respond
      // to messages this content script doesn't understand.
      break;
  }

  return true;
});

// Handlers
// handleExtractJob

const handleExtractJob = async (sendResponse) => {
  try {
    // 1. Extract the job
    const jobData = extractJobFromPage();

    // 2. Send the extracted data back
    sendResponse({
      success: true,
      data: jobData,
    });
  } catch (err) {
    sendResponse({
      success: false,
      error: err.message,
    });
  }
};
