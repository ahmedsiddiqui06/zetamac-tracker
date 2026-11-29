chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'zt-toggle' });
  } catch {
    chrome.tabs.create({ url: 'https://arithmetic.zetamac.com/' });
  }
});
