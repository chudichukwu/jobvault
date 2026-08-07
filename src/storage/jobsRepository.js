// jobsRepository.js
// Responsibility: single place for all reads/writes to chrome.storage.local for jobs.
// Exposes: list(), get(id), upsert(job), update(id, patch), delete(id)

import jobModel from '../domain/jobModel.js';

const STORAGE_KEY = 'jobs';

// Promise-wrapped chrome.storage.local.get
function _getRawStorage() {
  return new Promise((resolve, reject) => {
    try {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          return reject(chrome.runtime.lastError);
        }
        resolve(result[STORAGE_KEY] || {});
      });
    } catch (err) {
      reject(err);
    }
  });
}

// Promise-wrapped chrome.storage.local.set
function _setRawStorage(obj) {
  return new Promise((resolve, reject) => {
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: obj }, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          return reject(chrome.runtime.lastError);
        }
        resolve();
      });
    } catch (err) {
      reject(err);
    }
  });
}

export async function list() {
  const map = await _getRawStorage();
  return Object.values(map).sort((a, b) => (b.savedAt || b.updatedAt).localeCompare(a.savedAt || a.updatedAt));
}

export async function get(id) {
  if (!id) return null;
  const map = await _getRawStorage();
  return map[id] || null;
}

// Upsert: merge incoming job with existing (if any) using domain merge logic
export async function upsert(incomingJob) {
  if (!incomingJob || !incomingJob.id) {
    throw new Error('Job with valid id is required for upsert');
  }

  const map = await _getRawStorage();
  const existing = map[incomingJob.id];
  const merged = existing ? jobModel.mergeJobs(existing, incomingJob) : jobModel.createJobFromExtraction(incomingJob);
  map[merged.id] = merged;
  await _setRawStorage(map);
  return merged;
}

// Update a job by applying a shallow patch (notes, status, tags, etc.)
export async function update(id, patch = {}) {
  if (!id) throw new Error('id required for update');
  const map = await _getRawStorage();
  const existing = map[id];
  if (!existing) throw new Error('Job not found');

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    ...patch,
    updatedAt: now,
  };

  // Ensure id/url remain consistent
  updated.id = existing.id;
  updated.url = existing.url;

  // Validate before saving
  if (!jobModel.validateJob(updated)) throw new Error('Updated job is invalid');

  map[id] = updated;
  await _setRawStorage(map);
  return updated;
}

export async function remove(id) {
  if (!id) throw new Error('id required for delete');
  const map = await _getRawStorage();
  if (map[id]) delete map[id];
  await _setRawStorage(map);
  return true;
}

export default {
  list,
  get,
  upsert,
  update,
  remove,
};
