/** Typed getElementById that fails loudly during development if markup drifts. */
export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

export const inputById = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
export const selectById = (id: string): HTMLSelectElement => byId<HTMLSelectElement>(id);
export const textareaById = (id: string): HTMLTextAreaElement => byId<HTMLTextAreaElement>(id);

export type MessageType = "success" | "warn" | "error";

export function showMessage(text: string, type: MessageType = "success"): void {
  const element = byId("message");
  element.textContent = text;
  element.className = `message show ${type}`;
}

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong.";
