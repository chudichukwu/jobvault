// Background service worker: context-menu + keyboard-shortcut quick save.
// Popup and dashboard read/write storage directly, so no message router needed.
import { extractFromTab } from "../lib/extractor";
import { saveJob } from "../lib/storage";

const MENU_ID = "jobvault-save";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Save job to JobVault",
    contexts: ["page"],
  });
});

async function quickSave(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (!tab?.id || !/^https?:/.test(tab.url ?? "")) return;
  const tabId = tab.id;
  try {
    const extracted = await extractFromTab(tabId);
    const { wasDuplicate } = await saveJob(extracted);
    await chrome.action.setBadgeText({ tabId, text: wasDuplicate ? "DUP" : "✓" });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#0f766e" });
  } catch {
    await chrome.action.setBadgeText({ tabId, text: "!" });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#dc2626" });
  }
  setTimeout(() => {
    void chrome.action.setBadgeText({ tabId, text: "" });
  }, 3000);
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) void quickSave(tab);
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== "save-job") return;
  void (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await quickSave(tab);
  })();
});
