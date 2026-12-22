// Toolbar button: open the soundboard (bundled inside the extension, works offline) in a tab; focus it if already open.
const PAGE = browser.runtime.getURL("index.html");
browser.action.onClicked.addListener(async () => {
  const [existing] = await browser.tabs.query({ url: PAGE });
  if (existing) { await browser.tabs.update(existing.id, { active: true }); await browser.windows.update(existing.windowId, { focused: true }); }
  else await browser.tabs.create({ url: PAGE });
});
