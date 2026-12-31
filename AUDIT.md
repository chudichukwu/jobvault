# JobVault — audit of the original code

Audited 2026-12-31 from `jobvault.zip`, `src/` only (`.git/`, `__MACOSX/`,
`.DS_Store` excluded and never executed). Original source preserved read-only
in `original-src/` next to this file.

## What you built

A Manifest V3 Chrome extension with a clean layered structure:

- `manifest.json` — MV3, module service worker, popup, content scripts on
  LinkedIn / Indeed / Glassdoor.
- `background/index.js` — message router: save current job, list, update,
  delete.
- `content/index.js` + `content/jobExtractor.js` — extraction on request.
- `domain/jobModel.js` — URL normalisation (strips fragments, `utm_*`,
  `fbclid`, `gclid`, trailing slash), deterministic ID = normalised URL,
  create/merge/validate with notes/status/tags/savedAt preservation.
- `storage/jobsRepository.js` — `chrome.storage.local` under key
  `jobvault_jobs`, duplicate = same normalised URL → merge instead of insert.
- `popup/` — save button, status filter chips, job cards with status select,
  delete, and link out. Controller/view split, centralised message constants.
- `shared/messageTypes.js` — message types + the five pipeline statuses.

The architecture instinct was good: domain logic separated from storage,
storage separated from UI, no framework, local-first. That skeleton is kept.

## What's broken

1. **Extraction almost certainly never ran.** `content/index.js` uses ES
   module `import` statements, but files listed in `content_scripts` are
   loaded as classic scripts — `import` is a syntax error there, so the
   content script fails to load and `chrome.tabs.sendMessage` gets no
   receiver ("Could not establish connection"). This is the main bug.
2. **Only three sites.** Host permissions + content-script matches cover only
   LinkedIn, Indeed, Glassdoor. Saving from a company careers page, Wellfound,
   a Nigerian job board, etc. fails outright — despite `activeTab` +
   `scripting` already being in permissions (and `scripting` never used).
3. **Extractor selectors don't match real pages.** It reads `h1`, `.company`,
   `.location`, `.salary` — generic class names those sites don't use. No
   JSON-LD `JobPosting` parsing (which most job pages embed), no OpenGraph
   fallback, no description, deadline, or source site captured.
4. **"Unknown" poisons merges.** Missing fields are filled with the string
   `"Unknown"`, which is truthy — so re-saving a job can overwrite a good
   company/location with "Unknown" during merge.
5. **Popup XSS / markup breakage.** Job title/company/location/URL are
   interpolated into `innerHTML` unescaped, and `data-id` embeds the raw URL.
   A title containing `<` or a URL containing `"` breaks the card; a hostile
   page title could inject markup into the popup.
6. **Dead UI.** An "Archived" filter chip exists but there is no `archived`
   status, so it always shows empty. Salary is saved but never displayed.
   Notes/tags exist in the model but have no UI. No search, sort, edit,
   export, or full-page tracker — everything is crammed in the popup.
7. **No icons.** Manifest declares no `icons` and no action icon, so Chrome
   shows the default puzzle piece.
8. **Smaller issues:** status values never validated; merge can't clear a
   field (except notes); read-modify-write storage has a race if two saves
   land together; no schema version/migration path; light-mode-only CSS;
   callback-style messaging mixed with async/await.

## What works (kept)

- MV3 + module service worker — already the modern shape.
- URL normalisation and duplicate-by-normalised-URL with merge semantics.
- Status pipeline: saved → applied → interview → offer → rejected.
- `chrome.storage.local` local-first storage, same key `jobvault_jobs`, so
  any jobs saved by the old build are picked up by the new one.
- Layered structure and centralised constants.

## Kept vs replaced

| Area | Decision | Why |
|---|---|---|
| Manifest | Rewritten | Drop broad host permissions + static content scripts; `activeTab` + `scripting` injection on user action works on any site with minimal permissions. Add icons, context menu, keyboard command, options page. |
| Extraction | Replaced | Self-contained injected function: JSON-LD `JobPosting` → LinkedIn/Indeed selectors → OpenGraph/meta → DOM heuristics; captures salary, deadline, description, source. No `import` in page context. |
| Domain model | Kept + extended | Same normalisation/statuses; added title+company duplicate detection, deadline/description/source fields, validation, CSV/JSON helpers as pure testable functions. |
| Storage | Kept + hardened | Same key; promise API, schema version, migration of old `platform` field, serialised writes. |
| Popup | Replaced | Editable preview form before saving (fix extraction mistakes), duplicate warning, recent jobs, link to dashboard. All rendering via `textContent`/DOM APIs — no unescaped `innerHTML`. |
| Tracker | New | Full-page dashboard: stats, search, filter, sort, edit, notes, tags, delete, CSV/JSON export, JSON import. |
| Background | Slimmed | Context menu + keyboard shortcut save; popup/dashboard talk to storage directly instead of message-routing everything. |
| Styling | Replaced | Modern CSS, dark-mode aware via `prefers-color-scheme`, no external assets (MV3 CSP). |
