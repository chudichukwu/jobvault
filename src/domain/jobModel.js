// Add this at the top of the file — documents the shape
/**
 * @typedef {Object} Job
 * @property {string} id - Normalized URL used as unique ID
 * @property {string} url - Original job listing URL
 * @property {string} title - Job title
 * @property {string} company - Company name
 * @property {string} location - Job location
 * @property {string} salary - Salary range if available
 * @property {string} platform - linkedin | indeed | glassdoor
 * @property {string} status - saved | applied | interview | offer | rejected
 * @property {string} notes - User notes
 * @property {string[]} tags - User tags
 * @property {string} savedAt - ISO timestamp
 * @property {string} updatedAt - ISO timestamp
 */

import { JOB_STATUS } from "../shared/messageTypes.js";

// Normalize a job URL so the same job produces the same ID.
// Removes fragments, tracking parameters, and unnecessary trailing slashes.
export function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);

    // Remove URL fragment
    url.hash = "";

    // Remove common tracking parameters
    const params = new URLSearchParams(url.search);

    for (const key of Array.from(params.keys())) {
      if (key.startsWith("utm_") || key === "fbclid" || key === "gclid") {
        params.delete(key);
      }
    }

    url.search = params.toString();

    // Remove trailing slash unless the path is just "/"
    let pathname = url.pathname || "";

    if (pathname.endsWith("/") && pathname !== "/") {
      pathname = pathname.slice(0, -1);
    }

    url.pathname = pathname;

    return url.toString();
  } catch (err) {
    // Return a trimmed value if URL parsing fails.
    return rawUrl ? String(rawUrl).trim() : "";
  }
}

// Use the normalized URL as the Job's deterministic ID.
export function generateId(url) {
  return normalizeUrl(url);
}

// Check whether a Job has the minimum required structure.
export function validateNewJob(job) {
  if (!job || !job.url) return false;
  if (!job.id || job.id !== generateId(job.url)) return false;
  return true;
}

export function validateJobUpdate(update) {
  // updates only need an id — not a full job shape
  if (!update || !update.id) return false;
  return true;
}

// Create a new Job from extracted data.
export function createJobFromExtraction(raw = {}) {
  const now = new Date().toISOString();

  if (!raw.url || !raw.url.trim()) {
    throw new Error("Cannot create job — URL is required");
  }
  const url = raw.url || "";
  const id = generateId(url);

  const job = {
    id,
    title: raw.title || "Unknown Title",
    company: raw.company || "Unknown Company",
    location: raw.location || "",
    salary: raw.salary || "",
    url,
    platform: raw.platform || "",

    status: raw.status || JOB_STATUS.SAVED,

    notes: raw.notes || "",
    tags: Array.isArray(raw.tags) ? raw.tags : [],

    savedAt: raw.savedAt || now,
    updatedAt: raw.updatedAt || now,
  };

  if (!validateNewJob(job)) {
    throw new Error(`Invalid job: url="${url}", generated id="${id}"`);
  }

  return job;
}

// Merge new information into an existing Job.
export function mergeJobs(existing = {}, incoming = {}) {
  // If there is no existing Job, create a new one.
  if (!existing || !existing.id) {
    return createJobFromExtraction(incoming);
  }

  const now = new Date().toISOString();

  const merged = {
    // Always preserve the existing ID.
    id: existing.id,

    // Prefer incoming information when available.
    url: incoming.url || existing.url || "",
    title: incoming.title || existing.title || "Unknown Title",
    company: incoming.company || existing.company || "Unknown Company",
    location: incoming.location || existing.location || "",
    salary: incoming.salary || existing.salary || "",
    platform: incoming.platform || existing.platform || "",

    // Preserve existing notes unless new notes are provided.
    notes:
      incoming.notes !== undefined && incoming.notes !== null
        ? incoming.notes // user explicitly set something (even empty)
        : existing.notes || "",

    // Preserve the existing status unless a new one is provided.
    status: incoming.status || existing.status || JOB_STATUS.SAVED,

    // Preserve existing tags unless new non-empty tags are provided.
    tags:
      Array.isArray(incoming.tags) && incoming.tags.length > 0
        ? incoming.tags
        : existing.tags || [],

    // Original save time should not change.
    savedAt: existing.savedAt || incoming.savedAt || now,

    // Every update gets a new timestamp.
    updatedAt: now,
  };

  if (!validateNewJob(merged)) {
    throw new Error("Merged job is invalid.");
  }

  return merged;
}

export default {
  normalizeUrl,
  generateId,
  validateNewJob,
  createJobFromExtraction,
  mergeJobs,
};
