// 툴바 아이콘을 누르면 탐색기 페이지를 새 탭으로 엽니다.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("page.html") });
});
