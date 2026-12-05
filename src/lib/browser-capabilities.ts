export function supportsOnDeviceTranscription(): boolean {
  return (
    typeof chrome.runtime.getContexts === "function"
    && typeof chrome.offscreen?.createDocument === "function"
    && typeof chrome.tabCapture?.getMediaStreamId === "function"
  );
}
