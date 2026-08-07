// Domain utilities for job objects: normalization, validation, and upsert merge logic.
// Responsibilities:
// - Normalize URLs to use as deterministic IDs for deduplication
// - Create a well-formed Job object from extracted raw data
// - Merge incoming job data with existing saved job (idempotent upsert)

// Job shape (MVP):
// {
//   id, title, company, location, salary, url, platform,
//   notes, status, tags, savedAt, updatedAt
// }

// Remove common tracking params and fragments, normalize trailing slash
function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);

    // Remove fragment
    url.hash = '';

    // Remove common tracking query params (utm_*, fbclid)
    const params = new URLSearchParams(url.search);
    for (const key of Array.from(params.keys())) {
      if (key.startsWith('utm_') || key === 'fbclid' || key === 'gclid') {
        params.delete(key);
      }
    }
    // Set cleaned search params
    url.search = params.toString();

    // Normalize: remove trailing slash (but keep if path is root '')
    let pathname = url.pathname || '';
    if (pathname.endsWith('/') && pathname !== '/') pathname = pathname.slice(0, -1);
    url.pathname = pathname;

    return url.toString();
  } catch (err) {
    // If URL parsing fails, return the raw input trimmed — caller should validate
    return rawUrl ? String(rawUrl).trim() : '';
  }
}

// For MVP, use normalized URL as deterministic ID
export function generateId(url) {
  return normalizeUrl(url);
}

export function validateJob(job) {
  if (!job) return false;
  if (!job.url) return false;
  // id should match normalized url
  if (!job.id || job.id !== generateId(job.url)) return false;
  return true;
}

export function createJobFromExtraction(raw = {}) {
  const now = new Date().toISOString();
  const url = raw.url || '';
  const id = generateId(url);

  const job = {
    id,
    title: raw.title || '',
    company: raw.company || '',
    location: raw.location || '',
    salary: raw.salary || '',
    url,
    platform: raw.platform || '',
    notes: raw.notes || '',
    status: raw.status || 'saved',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    savedAt: raw.savedAt || now,
    updatedAt: raw.updatedAt || now,
  };

  if (!validateJob(job)) {
    throw new Error('Invalid job object created — URL is required and ID must be derived from it.');
  }

  return job;
}

// Merge incoming job into existing one for idempotent upsert behavior.
// Rules (MVP):
// - Preserve existing.notes and existing.tags unless incoming provides non-empty values
// - Overwrite title/company/location/salary/platform if incoming has values
// - Keep savedAt from existing if present; updatedAt becomes now
export function mergeJobs(existing = {}, incoming = {}) {
  if (!existing || !existing.id) return createJobFromExtraction(incoming);

  const now = new Date().toISOString();
  const merged = {
    id: existing.id,
    url: existing.url || incoming.url || '',
    title: incoming.title || existing.title || '',
    company: incoming.company || existing.company || '',
    location: incoming.location || existing.location || '',
    salary: incoming.salary || existing.salary || '',
    platform: incoming.platform || existing.platform || '',
    notes: (incoming.notes && incoming.notes.trim() !== '') ? incoming.notes : (existing.notes || ''),
    status: incoming.status || existing.status || 'saved',
    tags: (Array.isArray(incoming.tags) && incoming.tags.length > 0) ? incoming.tags : (existing.tags || []),
    savedAt: existing.savedAt || incoming.savedAt || now,
    updatedAt: now,
  };

  if (!validateJob(merged)) {
    throw new Error('Merged job is invalid.');
  }

  return merged;
}

export default {
  normalizeUrl,
  generateId,
  validateJob,
  createJobFromExtraction,
  mergeJobs,
};
