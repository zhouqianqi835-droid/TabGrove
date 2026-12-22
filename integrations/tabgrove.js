// Open Anyway keeps the reloaded copy as the source and clicks in the live tab.
export async function reportBranch(live, copy, label = '') {
  try {
    await chrome.runtime.sendMessage('alhifcogkpodmmcdebjbmaeblnjkmgbd',
      {op:'handoff', live, copy, label})
  } catch { /* TabGrove is optional. Keep Open Anyway usable on its own. */ }
}
