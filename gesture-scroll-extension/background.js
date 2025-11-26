let isRunning = false;

chrome.action.onClicked.addListener(async (tab) => {
  // 检查是否是特殊页面（如 chrome:// 开头），这些页面无法注入脚本
  if (tab.url.startsWith("chrome://") || tab.url.startsWith("edge://")) return;

  // 切换状态逻辑（简单实现：每次点击都重新注入主逻辑，主逻辑内部判断是开启还是关闭）
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: [
      "lib/camera_utils.js",
      "lib/control_utils.js",
      "lib/drawing_utils.js",
      "lib/hands.js",
      "content.js"
    ]
  });
});