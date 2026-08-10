// Centralized message type constants for popup <-> background <-> content communication
// Central message constants
// import this everywhere — never hardcode strings

export const MESSAGE_TYPES = {
  SAVE_CURRENT_JOB: "SAVE_CURRENT_JOB",
  LIST_SAVED_JOBS: "LIST_SAVED_JOBS",
  UPDATE_JOB_METADATA: "UPDATE_JOB_METADATA",
  DELETE_JOB: "DELETE_JOB",
  EXTRACT_JOB: "EXTRACT_JOB",
};

export const JOB_STATUS = {
  SAVED: "saved",
  APPLIED: "applied",
  INTERVIEW: "interview",
  OFFER: "offer",
  REJECTED: "rejected",
};
