const saveBtn = document.getElementById("saveBtn");
const tabList = document.getElementById("tabList");

function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function getFaviconUrl(url) {
  try {
    return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}`;
  } catch {
    return "";
  }
}

// 应用 i18n 翻译
document.querySelectorAll("[data-i18n]").forEach((el) => {
  el.textContent = chrome.i18n.getMessage(el.dataset.i18n);
});
document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
  el.placeholder = chrome.i18n.getMessage(el.dataset.i18nPlaceholder);
});

// 页面加载时显示已保存的标签
loadTabs();

// 清空全部列表
document.getElementById("clearAllBtn").addEventListener("click", async () => {
  const result = await chrome.storage.local.get("savedTabs");
  const savedTabs = result.savedTabs || [];
  if (savedTabs.length === 0) return;
  await chrome.storage.local.set({ savedTabs: [] });
  loadTabs();
});

// 全部还原按钮
document.getElementById("restoreAllBtn").addEventListener("click", async () => {
  const result = await chrome.storage.local.get("savedTabs");
  const savedTabs = result.savedTabs || [];

  if (savedTabs.length === 0) return;

  // 全部打开
  await Promise.all(savedTabs.map((tab) => chrome.tabs.create({ url: tab.url })));

  // 清空列表
  await chrome.storage.local.set({ savedTabs: [] });
  loadTabs();
});


// 搜索
document.getElementById("searchInput").addEventListener("input", () => applySearch());

function applySearch() {
  const keyword = document.getElementById("searchInput").value.trim().toLowerCase();
  document.querySelectorAll(".tab-item").forEach((item) => {
    const text = item.querySelector(".tab-title").textContent.toLowerCase();
    item.style.display = text.includes(keyword) ? "flex" : "none";
  });
}

// 点击收纳按钮
saveBtn.addEventListener("click", async () => {
  const tabs = await chrome.tabs.query({ currentWindow: true });

  // 获取已有的标签列表
  const result = await chrome.storage.local.get("savedTabs");
  const savedTabs = result.savedTabs || [];

  // 把当前所有标签加进去（跳过内部页和固定标签）
  const closableTabs = tabs.filter((tab) => {
    if (!tab.url || tab.pinned) return false;
    return !["chrome://", "chrome-extension://", "edge://", "about:"].some((p) => tab.url.startsWith(p));
  });

  closableTabs.forEach((tab) => {
    savedTabs.push({
      title: tab.title,
      url: tab.url,
      favicon: getFaviconUrl(tab.url),
    });
  });

  if (closableTabs.length === 0) return;

  // 保存到本地
  await chrome.storage.local.set({ savedTabs });

  // 关闭可收纳的标签（保留一个空白页）
  const tabIds = closableTabs.map((t) => t.id);
  await chrome.tabs.create({ url: "chrome://newtab" });
  await chrome.tabs.remove(tabIds);

  // 刷新列表
  loadTabs();
});

// 加载并显示已保存的标签
async function loadTabs() {
  const result = await chrome.storage.local.get("savedTabs");
  const savedTabs = result.savedTabs || [];

  if (savedTabs.length === 0) {
    tabList.innerHTML = `<p class="empty">${chrome.i18n.getMessage("emptyState")}</p>`;
    return;
  }

  tabList.innerHTML = savedTabs
    .map(
      (tab, index) => `
    <div class="tab-item" draggable="true" data-index="${index}" data-url="${escapeHtml(tab.url)}">
      <span class="drag-handle">⠿</span>
      <img src="${escapeHtml(tab.favicon)}" onerror="this.style.display='none'" />
      <span class="tab-title">${escapeHtml(tab.title || tab.url)}</span>
      <button class="delete-btn" data-index="${index}">×</button>
    </div>
  `,
    )
    .join("");

  applySearch();

  // 拖拽排序
  let dragIndex = null;
  document.querySelectorAll(".tab-item").forEach((item) => {
    item.addEventListener("dragstart", (e) => {
      dragIndex = parseInt(item.dataset.index);
      item.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    item.addEventListener("dragend", () => {
      item.classList.remove("dragging");
      document.querySelectorAll(".tab-item").forEach(i => i.classList.remove("drag-over"));
    });
    item.addEventListener("dragover", (e) => {
      e.preventDefault();
      document.querySelectorAll(".tab-item").forEach(i => i.classList.remove("drag-over"));
      item.classList.add("drag-over");
    });
    item.addEventListener("drop", async (e) => {
      e.preventDefault();
      const dropIndex = parseInt(item.dataset.index);
      if (dragIndex === null || dragIndex === dropIndex) return;
      const result = await chrome.storage.local.get("savedTabs");
      const savedTabs = result.savedTabs || [];
      const [moved] = savedTabs.splice(dragIndex, 1);
      savedTabs.splice(dropIndex, 0, moved);
      await chrome.storage.local.set({ savedTabs });
      loadTabs();
    });
  });

  // 删除单条
  document.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const index = parseInt(btn.dataset.index);
      const result = await chrome.storage.local.get("savedTabs");
      const savedTabs = result.savedTabs || [];
      savedTabs.splice(index, 1);
      await chrome.storage.local.set({ savedTabs });
      loadTabs();
    });
  });

  // 点击标签还原
  document.querySelectorAll(".tab-item").forEach((item) => {
    item.addEventListener("click", async (e) => {
      if (e.target.classList.contains('delete-btn') || e.target.classList.contains('drag-handle')) return;
      const url = item.dataset.url;
      const index = parseInt(item.dataset.index);

      // 打开标签
      await chrome.tabs.create({ url });

      // 从列表中移除
      const result = await chrome.storage.local.get("savedTabs");
      const savedTabs = result.savedTabs || [];
      savedTabs.splice(index, 1);
      await chrome.storage.local.set({ savedTabs });

      // 刷新列表
      loadTabs();
    });
  });
}
