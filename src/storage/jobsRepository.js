import {
  createJobFromExtraction,
  mergeJobs,
  generateId,
  validateNewJob,
  validateJobUpdate,
} from "../domain/jobModel.js";

const STORAGE_KEY = "jobvault_jobs";

// Private helpers - readAll, writeAll

// Read all jobs from Chrome storage.
// Always returns an array.
const readAll = () =>
  new Promise((resolve, reject) => {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      const jobs = result[STORAGE_KEY];

      resolve(Array.isArray(jobs) ? jobs : []);
    });
  });

// Write all jobs to Chrome storage.
const writeAll = (jobs) =>
  new Promise((resolve, reject) => {
    chrome.storage.local.set({ [STORAGE_KEY]: jobs }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      resolve();
    });
  });

// Public API
// ------------------------------------------------------------

// Get all saved jobs.
export async function getAllJobs() {
  return readAll();
}

// Get one job by its ID.
// Returns the Job if found, otherwise null.
export async function getJobById(id) {
  if (!id) return null;

  const jobs = await readAll();

  return jobs.find((job) => job.id === id) ?? null;
}

// Save a job.
//
// If the job already exists:
//   → merge new information into existing job
//
// If it doesn't exist:
//   → create a new Job
//
// Returns:
// {
//   job,
//   wasDuplicate
// }
export async function saveJob(rawData) {
  if (!rawData || !rawData.url) {
    throw new Error("Job URL is required");
  }

  const jobs = await readAll();

  // Generate deterministic ID from normalized URL.
  const incomingId = generateId(rawData.url);

  // Check whether this job already exists.
  const existingIndex = jobs.findIndex((job) => job.id === incomingId);

  // ----------------------------------------------------------
  // Existing job → merge
  // ----------------------------------------------------------

  if (existingIndex !== -1) {
    const merged = mergeJobs(jobs[existingIndex], rawData);

    // Validate before saving.
    if (!validateNewJob(merged)) {
      throw new Error("Merged job is invalid");
    }

    jobs[existingIndex] = merged;

    await writeAll(jobs);

    return {
      job: merged,
      wasDuplicate: true,
    };
  }

  // ----------------------------------------------------------
  // New job → create
  // ----------------------------------------------------------

  const newJob = createJobFromExtraction(rawData);

  // Validate before saving.
  if (!validateNewJob(newJob)) {
    throw new Error("New job is invalid");
  }

  jobs.push(newJob);

  await writeAll(jobs);

  return {
    job: newJob,
    wasDuplicate: false,
  };
}

// Update specific fields on an existing Job.
//
// Example:
// updateJobById(id, {
//   status: JOB_STATUS.APPLIED,
//   notes: "Applied through LinkedIn"
// });
export async function updateJobById(id, updates = {}) {
  if (!id) {
    throw new Error("Job ID is required for update");
  }

  const update = {
    id,
    ...updates,
  };

  if (!validateJobUpdate(update)) {
    throw new Error("Invalid job update");
  }

  const jobs = await readAll();

  const index = jobs.findIndex((job) => job.id === id);

  if (index === -1) {
    return null;
  }

  const existingJob = jobs[index];

  const updatedJob = mergeJobs(existingJob, {
    ...updates,
    url: existingJob.url,
  });

  if (!validateNewJob(updatedJob)) {
    throw new Error("Updated job is invalid");
  }

  jobs[index] = updatedJob;

  await writeAll(jobs);

  return updatedJob;
}

// Delete a Job by ID.
//
// Returns:
// true  → job was deleted
// false → job wasn't found
export async function deleteJobById(id) {
  if (!id) {
    throw new Error("Job ID is required for deletion");
  }

  const jobs = await readAll();

  const filteredJobs = jobs.filter((job) => job.id !== id);

  // Nothing was removed.
  if (filteredJobs.length === jobs.length) {
    return false;
  }

  await writeAll(filteredJobs);

  return true;
}

// Delete every saved Job.

// Mainly useful during development/testing.
export async function clearAllJobs() {
  await writeAll([]);
}

// Default export
// ------------------------------------------------------------
export default {
  getAllJobs,
  getJobById,
  saveJob,
  updateJobById,
  deleteJobById,
  clearAllJobs,
};
