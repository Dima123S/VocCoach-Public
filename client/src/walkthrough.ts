export const WALKTHROUGH_VERSION = "v1";
export const WALKTHROUGH_OPEN_EVENT = "vc-walkthrough-open";

export function walkthroughStorageKey(userId: number) {
  return `vc_walkthrough_${WALKTHROUGH_VERSION}_${userId}`;
}

export function isWalkthroughDone(userId: number) {
  return localStorage.getItem(walkthroughStorageKey(userId)) === "1";
}

export function markWalkthroughDone(userId: number) {
  localStorage.setItem(walkthroughStorageKey(userId), "1");
}

export function resetWalkthrough(userId: number) {
  localStorage.removeItem(walkthroughStorageKey(userId));
}

export function openWalkthrough() {
  window.dispatchEvent(new Event(WALKTHROUGH_OPEN_EVENT));
}
