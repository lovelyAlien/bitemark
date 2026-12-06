// BiteMark 탐색기: 전체 북마크를 트리로 보여주고, 선택한 링크의 통계를 보고 JSON으로 내보냅니다.
// 읽기 전용입니다. 북마크를 수정하거나 삭제하지 않습니다.

const DAY = 24 * 60 * 60 * 1000;

const state = {
  rootId: null,
  byId: new Map(),        // id -> BookmarkTreeNode
  parent: new Map(),      // id -> parentId
  linksUnder: new Map(),  // folderId -> 하위 모든 링크 id 배열
  allLinks: [],           // 모든 링크 노드
  selected: new Set(),    // 선택된 링크 id
  checkboxes: new Map(),  // id -> Set<HTMLInputElement> (화면에 그려진 체크박스)
};

const $ = (sel) => document.querySelector(sel);

// ---------- 데이터 ----------

function index(node, parentId) {
  state.byId.set(node.id, node);
  if (parentId !== null) state.parent.set(node.id, parentId);
  if (node.url) {
    state.allLinks.push(node);
    return [node.id];
  }
  let ids = [];
  for (const child of node.children ?? []) ids = ids.concat(index(child, node.id));
  state.linksUnder.set(node.id, ids);
  return ids;
}

function folderPath(id) {
  const parts = [];
  let p = state.parent.get(id);
  while (p && p !== state.rootId) {
    parts.unshift(state.byId.get(p).title || "(이름 없음)");
    p = state.parent.get(p);
  }
  return parts.join(" / ");
}

function fullPath(folderId) {
  const node = state.byId.get(folderId);
  const parentPath = folderPath(folderId);
  return parentPath ? `${parentPath} / ${node.title}` : node.title;
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    let s = u.protocol + "//" + u.hostname.toLowerCase().replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + u.search;
    return s;
  } catch {
    return url;
  }
}

function fmtDate(ms) {
  if (!ms) return "-";
  return new Date(ms).toLocaleDateString("ko-KR", { year: "2-digit", month: "2-digit", day: "2-digit" });
}

function iso(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

function targetLinks() {
  if (state.selected.size === 0) return state.allLinks;
  return state.allLinks.filter((l) => state.selected.has(l.id));
}

// ---------- 체크박스 ----------

function makeCheckbox(id) {
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.dataset.id = id;
  cb.addEventListener("change", () => toggle(id, cb.checked));
  if (!state.checkboxes.has(id)) state.checkboxes.set(id, new Set());
  state.checkboxes.get(id).add(cb);
  syncCheckbox(id, cb);
  return cb;
}

function syncCheckbox(id, cb) {
  const node = state.byId.get(id);
  if (node.url) {
    cb.checked = state.selected.has(id);
    cb.indeterminate = false;
    return;
  }
  const ids = state.linksUnder.get(id);
  if (ids.length === 0) {
    cb.checked = false;
    cb.indeterminate = false;
    cb.disabled = true;
    return;
  }
  let n = 0;
  for (const l of ids) if (state.selected.has(l)) n++;
  cb.checked = n === ids.length;
  cb.indeterminate = n > 0 && n < ids.length;
}

function refreshCheckboxes() {
  for (const [id, set] of state.checkboxes) {
    for (const cb of set) {
      if (!cb.isConnected) { set.delete(cb); continue; }
      syncCheckbox(id, cb);
    }
    if (set.size === 0) state.checkboxes.delete(id);
  }
}

function toggle(id, on) {
  const node = state.byId.get(id);
  const ids = node.url ? [id] : state.linksUnder.get(id);
  for (const l of ids) on ? state.selected.add(l) : state.selected.delete(l);
  afterSelectionChange();
}

function afterSelectionChange() {
  refreshCheckboxes();
  renderStats();
  updateSummary();
  chrome.storage.local.set({ selectedIds: [...state.selected] });
}

// ---------- 트리 ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderLink(node, container, showPath) {
  const row = el("div", "link");
  row.append(makeCheckbox(node.id));

  const titleWrap = el("div");
  titleWrap.style.minWidth = "0";
  titleWrap.style.display = "flex";
  const a = el("a", null, node.title || node.url);
  a.title = node.url;
  if (/^https?:/i.test(node.url)) {
    a.href = node.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  titleWrap.append(a, el("span", "domain", domainOf(node.url)));
  row.append(titleWrap);

  const meta = el("span", "meta", `추가 ${fmtDate(node.dateAdded)}` + (node.dateLastUsed ? ` · 열람 ${fmtDate(node.dateLastUsed)}` : ""));
  row.append(meta);

  if (showPath) row.append(el("div", "path", folderPath(node.id)));
  container.append(row);
}

function renderFolder(node, container, open) {
  const details = el("details", "folder");
  const summary = el("summary");
  summary.append(
    makeCheckbox(node.id),
    el("span", "fname", node.title || "(이름 없음)"),
    el("span", "badge", String(state.linksUnder.get(node.id).length)),
  );
  const body = el("div", "children");
  details.append(summary, body);

  let rendered = false;
  const renderChildren = () => {
    if (rendered) return;
    rendered = true;
    for (const child of node.children ?? []) {
      if (child.url) renderLink(child, body, false);
      else renderFolder(child, body, false);
    }
  };
  details.addEventListener("toggle", () => { if (details.open) renderChildren(); });
  if (open) { details.open = true; renderChildren(); }
  container.append(details);
}

function renderTree() {
  const tree = $("#tree");
  tree.textContent = "";
  const root = state.byId.get(state.rootId);
  for (const top of root.children ?? []) renderFolder(top, tree, true);
}

// ---------- 검색 ----------

const MAX_RESULTS = 500;

function renderSearch(q) {
  const results = $("#results");
  const tree = $("#tree");
  results.textContent = "";
  if (!q) {
    results.hidden = true;
    tree.hidden = false;
    refreshCheckboxes();
    return;
  }
  tree.hidden = true;
  results.hidden = false;

  const needle = q.toLowerCase();
  const matches = state.allLinks.filter(
    (l) => (l.title || "").toLowerCase().includes(needle) || l.url.toLowerCase().includes(needle),
  );

  const head = el("div", "results-head");
  head.append(el("span", null, `${matches.length}개 일치` + (matches.length > MAX_RESULTS ? ` (상위 ${MAX_RESULTS}개 표시)` : "")));
  if (matches.length) {
    const selBtn = el("button", null, "결과 모두 선택");
    selBtn.addEventListener("click", () => {
      for (const m of matches) state.selected.add(m.id);
      afterSelectionChange();
    });
    const unselBtn = el("button", null, "결과 선택 해제");
    unselBtn.addEventListener("click", () => {
      for (const m of matches) state.selected.delete(m.id);
      afterSelectionChange();
    });
    head.append(selBtn, unselBtn);
  }
  results.append(head);
  for (const m of matches.slice(0, MAX_RESULTS)) renderLink(m, results, true);
}

// ---------- 통계 ----------

const AGE_BUCKETS = [
  { label: "1개월 이내", max: 30 },
  { label: "1~3개월", max: 90 },
  { label: "3~6개월", max: 180 },
  { label: "6~12개월", max: 365 },
  { label: "1~2년", max: 730 },
  { label: "2년 이상", max: Infinity },
];

function computeStats(links) {
  const now = Date.now();
  const ages = AGE_BUCKETS.map(() => 0);
  let neverOpened = 0;
  const domains = new Map();
  const dupGroups = new Map();

  for (const l of links) {
    const days = l.dateAdded ? (now - l.dateAdded) / DAY : Infinity;
    const idx = AGE_BUCKETS.findIndex((b) => days < b.max);
    ages[idx === -1 ? AGE_BUCKETS.length - 1 : idx]++;
    if (!l.dateLastUsed) neverOpened++;
    const d = domainOf(l.url) || "(기타)";
    domains.set(d, (domains.get(d) ?? 0) + 1);
    const key = normalizeUrl(l.url);
    if (!dupGroups.has(key)) dupGroups.set(key, []);
    dupGroups.get(key).push(l);
  }

  const dups = [...dupGroups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
  const extraCopies = dups.reduce((s, g) => s + g.length - 1, 0);
  const topDomains = [...domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const oldest = [...links].filter((l) => l.dateAdded).sort((a, b) => a.dateAdded - b.dateAdded).slice(0, 8);
  const ages90 = links.filter((l) => l.dateAdded && now - l.dateAdded > 90 * DAY && !l.dateLastUsed).length;

  return { ages, neverOpened, dups, extraCopies, topDomains, oldest, ages90 };
}

function renderStats() {
  const box = $("#stats");
  box.textContent = "";
  const links = targetLinks();
  const isSelection = state.selected.size > 0;
  const s = computeStats(links);

  box.append(el("h2", null, isSelection ? "선택한 링크" : "전체 링크 (선택 없음)"));
  box.append(el("div", "big", `${links.length.toLocaleString()}개`));

  const kv = (k, v) => {
    const row = el("div", "kv");
    row.append(el("span", null, k), el("b", null, v));
    box.append(row);
  };
  kv("한 번도 안 연 링크", `${s.neverOpened.toLocaleString()}개`);
  kv("90일 넘게 묵고 안 연 링크", `${s.ages90.toLocaleString()}개`);
  kv("중복 URL (여분 사본)", `${s.extraCopies.toLocaleString()}개`);

  box.append(el("h3", null, "추가 시점 분포"));
  const maxAge = Math.max(1, ...s.ages);
  AGE_BUCKETS.forEach((b, i) => {
    const row = el("div", "barrow");
    const barWrap = el("div");
    const bar = el("div", "bar");
    bar.style.width = `${(s.ages[i] / maxAge) * 100}%`;
    barWrap.append(bar);
    row.append(el("span", null, b.label), barWrap, el("span", "n", String(s.ages[i])));
    box.append(row);
  });

  if (s.topDomains.length) {
    box.append(el("h3", null, "많이 저장한 사이트"));
    const maxD = s.topDomains[0][1];
    for (const [d, n] of s.topDomains) {
      const row = el("div", "barrow");
      row.style.gridTemplateColumns = "120px minmax(0,1fr) 40px";
      const name = el("span", null, d);
      name.style.overflow = "hidden";
      name.style.textOverflow = "ellipsis";
      name.style.whiteSpace = "nowrap";
      const barWrap = el("div");
      const bar = el("div", "bar");
      bar.style.width = `${(n / maxD) * 100}%`;
      barWrap.append(bar);
      row.append(name, barWrap, el("span", "n", String(n)));
      box.append(row);
    }
  }

  if (s.oldest.length) {
    box.append(el("h3", null, "가장 오래된 링크"));
    const ol = el("ol", "small");
    for (const l of s.oldest) {
      const li = el("li");
      const a = el("a", null, l.title || l.url);
      if (/^https?:/i.test(l.url)) { a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      li.append(a, el("span", "meta", ` · ${fmtDate(l.dateAdded)}`));
      ol.append(li);
    }
    box.append(ol);
  }

  if (s.dups.length) {
    box.append(el("h3", null, "중복 URL"));
    const ol = el("ol", "small");
    for (const g of s.dups.slice(0, 8)) {
      const li = el("li");
      li.append(el("span", null, g[0].title || g[0].url), el("span", "meta", ` · ${g.length}곳: ${g.map((l) => folderPath(l.id) || "/").join(", ")}`));
      ol.append(li);
    }
    box.append(ol);
  }

  box.append(el("h3", null, "참고"));
  box.append(el("p", "note", "'열람' 날짜는 북마크를 통해 연 기록만 반영되고, Chrome 114 이후부터 기록돼요. 주소창에 직접 입력해서 연 경우는 '안 연 링크'로 잡힐 수 있어요."));
}

function updateSummary() {
  const folders = state.linksUnder.size;
  $("#summary").textContent =
    `링크 ${state.allLinks.length.toLocaleString()}개 · 폴더 ${folders.toLocaleString()}개 · 선택 ${state.selected.size.toLocaleString()}개`;
  $("#export").disabled = state.selected.size === 0;
}

// ---------- 내보내기 ----------

function topSelectedFolders() {
  // 하위 링크가 모두 선택된 폴더 중, 부모 폴더는 완전히 선택되지 않은 최상위 폴더만
  const full = new Set();
  for (const [id, ids] of state.linksUnder) {
    if (id === state.rootId || ids.length === 0) continue;
    if (ids.every((l) => state.selected.has(l))) full.add(id);
  }
  return [...full].filter((id) => !full.has(state.parent.get(id))).map(fullPath);
}

function exportSelected() {
  const links = state.allLinks.filter((l) => state.selected.has(l.id));
  const payload = {
    exportedAt: new Date().toISOString(),
    count: links.length,
    fullySelectedFolders: topSelectedFolders(),
    bookmarks: links.map((l) => ({
      id: l.id,
      title: l.title,
      url: l.url,
      folderPath: folderPath(l.id),
      dateAdded: iso(l.dateAdded),
      dateLastUsed: iso(l.dateLastUsed),
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const a = document.createElement("a");
  a.href = url;
  a.download = `bookmarks-${stamp}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- 시작 ----------

function bindUI() {
  let timer;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => renderSearch(e.target.value.trim()), 150);
  });
  $("#selectAll").addEventListener("click", () => {
    for (const l of state.allLinks) state.selected.add(l.id);
    afterSelectionChange();
  });
  $("#clearSel").addEventListener("click", () => {
    state.selected.clear();
    afterSelectionChange();
  });
  $("#export").addEventListener("click", exportSelected);
  $("#reload").addEventListener("click", () => location.reload());

  const showChanged = () => { $("#changed").hidden = false; };
  chrome.bookmarks.onCreated.addListener(showChanged);
  chrome.bookmarks.onRemoved.addListener(showChanged);
  chrome.bookmarks.onChanged.addListener(showChanged);
  chrome.bookmarks.onMoved.addListener(showChanged);
}

async function init() {
  const [root] = await chrome.bookmarks.getTree();
  state.rootId = root.id;
  index(root, null);

  const saved = await chrome.storage.local.get("selectedIds");
  for (const id of saved.selectedIds ?? []) {
    if (state.byId.get(id)?.url) state.selected.add(id);
  }

  renderTree();
  renderStats();
  updateSummary();
  bindUI();
}

init().catch((err) => {
  document.body.textContent = `북마크를 불러오지 못했어요: ${err.message}`;
});
