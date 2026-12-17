(function () {
  "use strict";

  var DATA = window.ARCHIVE_DATA;
  var MD = window.MarkdownLite;

  if (!DATA || !MD) {
    document.body.innerHTML =
      '<div style="padding:40px;font-family:sans-serif">未能载入档案数据，请确认 data.js 与 index.html 在同一目录。</div>';
    return;
  }

  var $ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  var $$ = function (selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  };

  var CATEGORY = {
    core: { label: "核心热统" },
    course: { label: "课程汇报" }
  };

  var SCOPES = {
    course: {
      label: "课程相关",
      cats: ["core", "course"],
      description: "显示与热统课程相关的全部内容，包括核心热统与课程汇报。"
    },
    core: {
      label: "核心热统",
      cats: ["core"],
      description: "只看直接讨论热力学 / 统计物理、公式、模型与物理论证的内容。"
    }
  };
  var SCOPE_ORDER = ["course", "core"];

  var state = {
    convId: DATA.conversations[0].id,
    scope: "course",
    q: "",
    showProgress: false,
    expanded: new Set(),
    editAvailable: false,
    editMode: false,
    bpState: null,
    editingKey: null,
    baseTexts: new Map(),
    edits: new Map()
  };

  var convMap = new Map(
    DATA.conversations.map(function (conv) {
      return [conv.id, conv];
    })
  );

  DATA.conversations.forEach(function (conv) {
    conv.messages.forEach(function (msg) {
      state.baseTexts.set(conv.id + ":" + msg.index, msg.text);
    });
  });

  var totalByCat = { core: 0, course: 0 };
  var totalProgress = 0;
  DATA.conversations.forEach(function (conv) {
    conv.messages.forEach(function (msg) {
      totalByCat[msg.category] += 1;
      if (msg.kind === "progress") totalProgress += 1;
    });
  });
  var totalMessages = totalByCat.core + totalByCat.course;

  var scopeCounts = {
    course: totalMessages,
    core: totalByCat.core
  };

  var el = {
    scopeSwitch: $("#scopeSwitch"),
    scopeNote: $("#scopeNote"),
    convHint: $("#convHint"),
    convList: $("#convList"),
    searchInput: $("#searchInput"),
    progressSwitch: $("#progressSwitch"),
    miniStats: $("#miniStats"),
    menuBtn: $("#menuBtn"),
    presentBtn: $("#presentBtn"),
    printBtn: $("#printBtn"),
    infoBtn: $("#infoBtn"),
    infoModal: $("#infoModal"),
    infoClose: $("#infoClose"),
    drawBackdrop: $("#drawerBackdrop"),
    convHeader: $("#convHeader"),
    resultCount: $("#resultCount"),
    hiddenNote: $("#hiddenNote"),
    expandAllBtn: $("#expandAllBtn"),
    collapseAllBtn: $("#collapseAllBtn"),
    transcript: $("#transcript"),
    emptyState: $("#emptyState"),
    editBtn: $("#editBtn"),
    editBanner: $("#editBanner"),
    editModal: $("#editModal"),
    editClose: $("#editClose"),
    editText: $("#editText"),
    editSave: $("#editSave"),
    editRestore: $("#editRestore"),
    editCancel: $("#editCancel"),
    editContext: $("#editContext"),
    editStatus: $("#editStatus"),
    toast: $("#toast")
  };

  var searchTimer = null;
  var toastTimer = null;

  function escapeHtml(value) {
    return MD.escapeHtml(value == null ? "" : value);
  }

  function pct(part, total) {
    if (!total) return "0.0";
    return ((part / total) * 100).toFixed(1);
  }

  function formatDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
  }

  function formatTime(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    var pad = function (num) {
      return String(num).padStart(2, "0");
    };
    return (
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      " " +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes())
    );
  }

  function getConv() {
    return convMap.get(state.convId) || DATA.conversations[0];
  }

  function scopeCats() {
    return SCOPES[state.scope].cats;
  }

  function queryMatches(msg, query) {
    return !query || msg.text.toLowerCase().indexOf(query) !== -1;
  }

  function visibleByKind(msg) {
    return state.showProgress || msg.kind !== "progress";
  }

  function filteredMessages(conv) {
    var cats = scopeCats();
    var query = state.q.trim().toLowerCase();
    return conv.messages.filter(function (msg) {
      return (
        cats.indexOf(msg.category) !== -1 &&
        visibleByKind(msg) &&
        queryMatches(msg, query)
      );
    });
  }

  function countByCategory(messages) {
    var counts = { core: 0, course: 0 };
    messages.forEach(function (msg) {
      counts[msg.category] += 1;
    });
    return counts;
  }

  function messageByKey(key) {
    var idx = Number(key.split(":").pop());
    var conv = getConv();
    return conv.messages[idx] || null;
  }

  function renderScopeButtons() {
    el.scopeSwitch.innerHTML = SCOPE_ORDER.map(function (key) {
      var scope = SCOPES[key];
      return (
        '<button class="scope-btn" data-scope="' +
        key +
        '" type="button" title="' +
        escapeHtml(scope.description) +
        '"><span>' +
        scope.label +
        '</span><span class="scope-count">' +
        scopeCounts[key] +
        "</span></button>"
      );
    }).join("");
  }

  function renderMiniStats() {
    el.miniStats.innerHTML =
      '<div class="mini-bar" aria-hidden="true">' +
      '<span class="seg-core" style="width:' +
      pct(totalByCat.core, totalMessages) +
      '%"></span>' +
      '<span class="seg-course" style="width:' +
      pct(totalByCat.course, totalMessages) +
      '%"></span>' +
      "</div>" +
      '<div class="mini-legend">' +
      '<div class="legend-row"><span class="dot core"></span>核心热统<strong>' +
      totalByCat.core +
      "</strong></div>" +
      '<div class="legend-row"><span class="dot course"></span>课程汇报<strong>' +
      totalByCat.course +
      "</strong></div>" +
      '<div class="legend-row"><span class="dot core"></span>课程相关合计<strong>' +
      totalMessages +
      "</strong></div>" +
      "</div>";
  }

  function renderConvList() {
    var query = state.q.trim().toLowerCase();
    var cats = scopeCats();

    el.convList.innerHTML = DATA.conversations
      .map(function (conv) {
        var matchCount = null;
        if (query) {
          matchCount = conv.messages.filter(function (msg) {
            return (
              cats.indexOf(msg.category) !== -1 &&
              visibleByKind(msg) &&
              queryMatches(msg, query)
            );
          }).length;
        }
        var meta =
          "<span>" +
          conv.messageCount +
          " 条</span>" +
          (matchCount !== null
            ? '<span class="conv-match">匹配 ' + matchCount + "</span>"
            : "");
        return (
          '<button class="conv-item' +
          (conv.id === state.convId ? " active" : "") +
          '" data-conv-id="' +
          conv.id +
          '" type="button">' +
          '<span class="conv-source">' +
          escapeHtml(conv.source || "AI") +
          "</span>" +
          '<span class="conv-title">' +
          escapeHtml(conv.sidebarTitle) +
          "</span>" +
          '<span class="conv-meta">' +
          meta +
          "</span>" +
          "</button>"
        );
      })
      .join("");

    el.convHint.textContent =
      DATA.conversations.length + " 段 / " + totalMessages + " 条";
  }

  function renderConvHeader() {
    var conv = getConv();
    var counts = countByCategory(conv.messages);
    var isFull = conv.origin === "embedded-codex-session";
    var sourceChip =
      '<span class="source-chip">' +
      escapeHtml(conv.source || "AI") +
      "</span>";
    var originChip =
      '<span class="source-chip secondary">' +
      (isFull ? "Codex 课程相关记录" : "公开分享 · 精选") +
      "</span>";
    var linkChip = conv.sourceUrl
      ? '<a class="source-chip secondary" href="' +
        escapeHtml(conv.sourceUrl) +
        '" target="_blank" rel="noopener noreferrer">原始分享链接 ↗</a>'
      : "";

    var meta = [];
    meta.push(
      '<span class="meta-item">' + conv.messageCount + " 条消息</span>"
    );
    if (conv.createdAt) {
      meta.push(
        '<span class="meta-item">' +
          escapeHtml(formatDate(conv.createdAt)) +
          (conv.updatedAt && conv.updatedAt !== conv.createdAt
            ? " 至 " + escapeHtml(formatDate(conv.updatedAt))
            : "") +
          "</span>"
      );
    }
    meta.push(
      '<span class="meta-item">核心热统 ' +
        counts.core +
        " · 课程汇报 " +
        counts.course +
        "</span>"
    );

    var callout = "";
    if (conv.curationNote) {
      callout =
        '<div class="callout">' +
        '<svg class="callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><circle cx="12" cy="8" r="0.9" fill="currentColor"></circle></svg>' +
        "<div><strong>整理说明：</strong>" +
        escapeHtml(conv.curationNote) +
        "</div></div>";
    } else if (isFull) {
      callout =
        '<div class="callout">' +
        '<svg class="callout-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v5"></path><circle cx="12" cy="8" r="0.9" fill="currentColor"></circle></svg>' +
        "<div>本段为 Codex 会话中与课程相关的记录；为便于展示，已删除与课程无关的工具操作记录。</div></div>";
    }

    el.convHeader.innerHTML =
      '<div class="conv-topline">' +
      sourceChip +
      originChip +
      linkChip +
      "</div>" +
      "<h2>" +
      escapeHtml(conv.sidebarTitle) +
      "</h2>" +
      '<p class="conv-fulltitle">' +
      escapeHtml(conv.title) +
      "</p>" +
      '<div class="conv-meta">' +
      meta.join('<span class="meta-dot"></span>') +
      "</div>" +
      callout;
  }

  function roleLabel(msg) {
    if (msg.role === "user") return "我的提问";
    if (msg.kind === "final") return "AI 最终回答";
    return "AI 过程更新";
  }

  function roleClass(msg) {
    if (msg.role === "user") return "user";
    return msg.kind === "final" ? "final" : "progress";
  }

  function isEdited(msg) {
    var key = state.convId + ":" + msg.index;
    return (
      state.edits.has(key) &&
      state.edits.get(key) !== state.baseTexts.get(key)
    );
  }

  function renderMessageCard(msg) {
    var key = state.convId + ":" + msg.index;
    var query = state.q.trim();
    var longMessage = msg.text.length > 700;
    var collapsed = longMessage && !query && !state.expanded.has(key);

    if (!msg._html) {
      msg._html = MD.render(msg.text);
    }

    var meta = msg.timestampShanghai
      ? '<span class="meta-item">' +
        escapeHtml(formatTime(msg.timestampShanghai)) +
        "</span>"
      : "";

    return (
      '<article class="msg-card ' +
      escapeHtml(msg.role) +
      " " +
      escapeHtml(msg.kind) +
      " " +
      escapeHtml(msg.category) +
      (collapsed ? " collapsed" : "") +
      '" data-key="' +
      key +
      '">' +
      '<header class="msg-head">' +
      '<span class="role-badge ' +
      roleClass(msg) +
      '">' +
      roleLabel(msg) +
      "</span>" +
      '<span class="cat-badge ' +
      msg.category +
      '">' +
      CATEGORY[msg.category].label +
      "</span>" +
      (isEdited(msg) ? '<span class="edited-badge">已修改</span>' : "") +
      '<span class="msg-meta">' +
      meta +
      "</span>" +
      '<button class="edit-btn" data-edit="' +
      key +
      '" type="button">编辑</button>' +
      '<button class="copy-btn" data-copy="' +
      key +
      '" type="button" title="复制原文">复制</button>' +
      "</header>" +
      '<div class="md-body">' +
      msg._html +
      "</div>" +
      (longMessage
        ? '<button class="toggle-btn" data-toggle="' +
          key +
          '" type="button" aria-expanded="' +
          (!collapsed) +
          '">' +
          (collapsed ? "展开全文" : "收起") +
          "</button>"
        : "") +
      "</article>"
    );
  }

  function renderTranscript() {
    var conv = getConv();
    var messages = filteredMessages(conv);
    var cats = scopeCats();
    var scopeMessages = conv.messages.filter(function (msg) {
      return cats.indexOf(msg.category) !== -1;
    });
    var hiddenProgress = state.showProgress
      ? 0
      : scopeMessages.filter(function (msg) {
          return msg.kind === "progress";
        }).length;
    var query = state.q.trim();

    el.resultCount.textContent =
      "显示 " +
      messages.length +
      " 条 / 本段保留 " +
      conv.messageCount +
      " 条";

    var notes = [];
    if (query) notes.push("搜索“" + query + "”");
    notes.push("范围：" + SCOPES[state.scope].label);
    if (hiddenProgress) notes.push("已隐藏 " + hiddenProgress + " 条 AI 过程更新");
    el.hiddenNote.textContent = notes.join(" · ");

    if (!messages.length) {
      el.transcript.innerHTML = "";
      el.emptyState.hidden = false;
      el.emptyState.innerHTML =
        '<div class="empty-title">没有符合条件的记录</div>' +
        "<p>可以清除搜索，或切换到“课程相关”，也可以打开“显示 AI 过程更新”。</p>" +
        '<button class="btn primary" id="emptyResetBtn" type="button">清除搜索与筛选</button>';
      var resetBtn = $("#emptyResetBtn");
      if (resetBtn) resetBtn.addEventListener("click", resetFilters);
      return;
    }

    el.emptyState.hidden = true;

    var groups = [];
    messages.forEach(function (msg) {
      var last = groups[groups.length - 1];
      if (!last || last.turn !== msg.turn) {
        groups.push({ turn: msg.turn, messages: [msg] });
      } else {
        last.messages.push(msg);
      }
    });

    el.transcript.innerHTML = groups
      .map(function (group, index) {
        return (
          '<section class="turn-block" data-turn="' +
          group.turn +
          '">' +
          '<div class="turn-marker"><span>第 ' +
          (index + 1) +
          " 轮</span></div>" +
          '<div class="turn-messages">' +
          group.messages
            .map(function (msg) {
              return renderMessageCard(msg);
            })
            .join("") +
          "</div>" +
          "</section>"
        );
      })
      .join("");

    highlightQuery();
  }

  function highlightQuery() {
    var query = state.q.trim();
    if (!query) return;
    var regex = new RegExp(MD.escapeRegExp(query), "gi");
    var walker = document.createTreeWalker(
      el.transcript,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          if (!node.nodeValue || !node.nodeValue.trim()) {
            return NodeFilter.FILTER_REJECT;
          }
          var parent = node.parentElement;
          while (parent && parent !== el.transcript) {
            if (
              parent.tagName === "SCRIPT" ||
              parent.tagName === "STYLE" ||
              parent.tagName === "MARK"
            ) {
              return NodeFilter.FILTER_REJECT;
            }
            parent = parent.parentElement;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    nodes.forEach(function (node) {
      var text = node.nodeValue;
      regex.lastIndex = 0;
      if (!regex.test(text)) return;
      regex.lastIndex = 0;

      var fragment = document.createDocumentFragment();
      var lastIndex = 0;
      var match;
      while ((match = regex.exec(text))) {
        if (match.index > lastIndex) {
          fragment.appendChild(
            document.createTextNode(text.slice(lastIndex, match.index))
          );
        }
        var mark = document.createElement("mark");
        mark.textContent = match[0];
        fragment.appendChild(mark);
        lastIndex = match.index + match[0].length;
      }
      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
      }
      node.parentNode.replaceChild(fragment, node);
    });
  }

  function updateChrome() {
    $$("#scopeSwitch .scope-btn").forEach(function (button) {
      var active = button.getAttribute("data-scope") === state.scope;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    el.scopeNote.textContent =
      SCOPES[state.scope].description +
      " 当前范围共 " +
      scopeCounts[state.scope] +
      " 条。";
    el.progressSwitch.checked = state.showProgress;
    renderConvList();
  }

  function setConv(convId) {
    if (!convMap.has(convId) || state.convId === convId) return;
    state.convId = convId;
    renderConvHeader();
    renderTranscript();
    updateChrome();
    writeHash();
    closeDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setScope(scope) {
    if (!SCOPES[scope]) return;
    state.scope = scope;
    renderTranscript();
    updateChrome();
    writeHash();
    closeDrawer();
  }

  function onSearchInput() {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      state.q = el.searchInput.value;
      renderTranscript();
      updateChrome();
      writeHash();
    }, 140);
  }

  function onProgressChange() {
    state.showProgress = el.progressSwitch.checked;
    renderTranscript();
    updateChrome();
    writeHash();
  }

  function resetFilters() {
    state.q = "";
    state.scope = "course";
    state.showProgress = false;
    el.searchInput.value = "";
    el.progressSwitch.checked = false;
    renderTranscript();
    updateChrome();
    writeHash();
  }

  function toggleCard(key) {
    var card = el.transcript.querySelector(
      '.msg-card[data-key="' + key.replace(/"/g, '\\"') + '"]'
    );
    if (!card) return;
    var button = card.querySelector(".toggle-btn");
    if (card.classList.contains("collapsed")) {
      card.classList.remove("collapsed");
      state.expanded.add(key);
      if (button) {
        button.textContent = "收起";
        button.setAttribute("aria-expanded", "true");
      }
    } else {
      card.classList.add("collapsed");
      state.expanded.delete(key);
      if (button) {
        button.textContent = "展开全文";
        button.setAttribute("aria-expanded", "false");
      }
    }
  }

  function expandAll() {
    $$(".msg-card.collapsed", el.transcript).forEach(function (card) {
      var key = card.getAttribute("data-key");
      card.classList.remove("collapsed");
      state.expanded.add(key);
      var button = card.querySelector(".toggle-btn");
      if (button) {
        button.textContent = "收起";
        button.setAttribute("aria-expanded", "true");
      }
    });
  }

  function collapseAll() {
    $$(".msg-card", el.transcript).forEach(function (card) {
      var button = card.querySelector(".toggle-btn");
      if (!button) return;
      card.classList.add("collapsed");
      state.expanded.delete(card.getAttribute("data-key"));
      button.textContent = "展开全文";
      button.setAttribute("aria-expanded", "false");
    });
  }

  function fallbackCopy(text) {
    var textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        }
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove("show");
    }, 1900);
  }

  function onTranscriptClick(event) {
    var edit = event.target.closest("[data-edit]");
    if (edit) {
      openEditor(edit.getAttribute("data-edit"));
      return;
    }
    var toggle = event.target.closest("[data-toggle]");
    if (toggle) {
      toggleCard(toggle.getAttribute("data-toggle"));
      return;
    }
    var copy = event.target.closest("[data-copy]");
    if (copy) {
      var msg = messageByKey(copy.getAttribute("data-copy"));
      if (!msg) return;
      copyText(msg.text).then(function (ok) {
        showToast(ok ? "已复制原文" : "复制失败，请手动选择文本");
      });
    }
  }

  function openDrawer() {
    document.body.classList.add("drawer-open");
  }

  function closeDrawer() {
    document.body.classList.remove("drawer-open");
  }

  function openInfo() {
    el.infoModal.classList.add("open");
  }

  function closeInfo() {
    el.infoModal.classList.remove("open");
  }

  function findMessage(key) {
    var split = key.lastIndexOf(":");
    if (split < 0) return null;
    var convId = key.slice(0, split);
    var index = Number(key.slice(split + 1));
    var conv = convMap.get(convId);
    if (!conv || !conv.messages[index]) return null;
    return { conv: conv, msg: conv.messages[index] };
  }

  function mapsEqual(left, right) {
    if (left.size !== right.size) return false;
    var same = true;
    left.forEach(function (value, key) {
      if (right.get(key) !== value) same = false;
    });
    return same;
  }

  function applyEdits() {
    DATA.conversations.forEach(function (conv) {
      conv.messages.forEach(function (msg) {
        var key = conv.id + ":" + msg.index;
        var base = state.baseTexts.get(key);
        var edited = state.edits.get(key);
        var next = edited != null ? edited : base;
        if (msg.text !== next) {
          msg.text = next;
          delete msg._html;
        }
      });
    });
  }

  async function loadAllDocs(collection) {
    var docs = [];
    var page = await collection.list({ order: "-createdAt", limit: 100 });
    while (page && page.length) {
      docs = docs.concat(page);
      if (page.next) {
        page = await collection.list({ cursor: page.next, limit: 100 });
      } else {
        break;
      }
    }
    return docs;
  }

  async function refreshEdits() {
    if (!state.bpState) return;
    var column = state.bpState.col("edits");
    var docs = await loadAllDocs(column);
    docs.sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    var next = new Map();
    docs.forEach(function (doc) {
      var value = doc.value;
      if (
        value &&
        typeof value === "object" &&
        typeof value.key === "string" &&
        typeof value.text === "string" &&
        !next.has(value.key)
      ) {
        next.set(value.key, value.text);
      }
    });
    var changed = !mapsEqual(state.edits, next);
    state.edits = next;
    applyEdits();
    if (changed) renderTranscript();
  }

  function setEditStatus(message, isError) {
    el.editStatus.textContent = message || "";
    el.editStatus.classList.toggle("error", Boolean(isError));
  }

  function openEditor(key) {
    if (!state.editAvailable || !state.bpState) {
      showToast("在线编辑暂不可用");
      return;
    }
    var found = findMessage(key);
    if (!found) return;
    state.editingKey = key;
    el.editText.value = found.msg.text;
    el.editContext.textContent =
      found.conv.sidebarTitle +
      " · " +
      roleLabel(found.msg) +
      (isEdited(found.msg) ? " · 已修改" : "");
    setEditStatus("");
    el.editModal.classList.add("open");
    window.setTimeout(function () {
      el.editText.focus();
    }, 40);
  }

  function closeEditor() {
    state.editingKey = null;
    el.editModal.classList.remove("open");
    el.editSave.disabled = false;
    el.editRestore.disabled = false;
  }

  function saveEditor() {
    if (!state.editingKey || !state.bpState) return;
    var key = state.editingKey;
    var text = el.editText.value.replace(/\r\n/g, "\n").trim();
    if (!text) {
      setEditStatus("内容不能为空。", true);
      return;
    }
    var bytes = new TextEncoder().encode(
      JSON.stringify({ key: key, text: text })
    ).length;
    if (bytes > 60000) {
      setEditStatus("内容太长，请缩短后再保存。", true);
      return;
    }
    el.editSave.disabled = true;
    el.editRestore.disabled = true;
    setEditStatus("正在保存…", false);
    var column = state.bpState.col("edits");
    column
      .add({ key: key, text: text })
      .then(function () {
        return refreshEdits();
      })
      .then(
        function () {
          closeEditor();
          showToast("已保存修改");
        },
        function (error) {
          setEditStatus(
            error && error.message ? error.message : "保存失败，请稍后再试。",
            true
          );
          el.editSave.disabled = false;
          el.editRestore.disabled = false;
        }
      );
  }

  function restoreOriginal() {
    if (!state.editingKey) return;
    var base = state.baseTexts.get(state.editingKey);
    if (base == null) return;
    el.editText.value = base;
    setEditStatus("已填入原文；点击“保存修改”后对所有访问者生效。", false);
  }

  function toggleEditMode() {
    if (!state.editAvailable) {
      showToast("在线编辑暂不可用");
      return;
    }
    state.editMode = !state.editMode;
    document.body.classList.toggle("editing", state.editMode);
    el.editBtn.textContent = state.editMode ? "完成编辑" : "编辑";
    el.editBanner.hidden = !state.editMode;
    if (!state.editMode) closeEditor();
  }

  async function initEditing() {
    if (!window.bp || typeof window.bp.state !== "function") return;
    try {
      var s = await window.bp.state();
      if (!s) return;
      state.bpState = s;
      state.editAvailable = true;
      document.body.classList.add("edit-available");
      await refreshEdits();
      window.addEventListener("focus", function () {
        if (state.editAvailable) refreshEdits().catch(function () {});
      });
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden && state.editAvailable) {
          refreshEdits().catch(function () {});
        }
      });
    } catch (error) {
      // The page still works read-only if page data is unavailable.
      state.editAvailable = false;
    }
  }

  function togglePresent() {
    var on = document.body.classList.toggle("presenting");
    el.presentBtn.textContent = on ? "退出演示" : "演示模式";
    if (on) closeDrawer();
  }

  function isTypingTarget(target) {
    if (!target) return false;
    var tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    );
  }

  function parseHash() {
    var hash = location.hash.replace(/^#/, "");
    if (!hash) return;
    var params = new URLSearchParams(hash);
    var convId = params.get("conv");
    if (convId && convMap.has(convId)) state.convId = convId;
    var scope = params.get("scope");
    if (scope && SCOPES[scope]) state.scope = scope;
    var q = params.get("q");
    if (q) state.q = q;
    state.showProgress = params.get("progress") === "1";
  }

  function writeHash() {
    var params = new URLSearchParams();
    params.set("conv", state.convId);
    params.set("scope", state.scope);
    if (state.q.trim()) params.set("q", state.q.trim());
    params.set("progress", state.showProgress ? "1" : "0");
    var hash = "#" + params.toString();
    if (location.hash === hash) return;
    try {
      history.replaceState(null, "", hash);
    } catch (error) {
      location.hash = hash;
    }
  }

  function bindEvents() {
    el.scopeSwitch.addEventListener("click", function (event) {
      var button = event.target.closest("[data-scope]");
      if (button) setScope(button.getAttribute("data-scope"));
    });
    el.convList.addEventListener("click", function (event) {
      var button = event.target.closest("[data-conv-id]");
      if (button) setConv(button.getAttribute("data-conv-id"));
    });
    el.searchInput.addEventListener("input", onSearchInput);
    el.progressSwitch.addEventListener("change", onProgressChange);
    el.transcript.addEventListener("click", onTranscriptClick);
    el.expandAllBtn.addEventListener("click", expandAll);
    el.collapseAllBtn.addEventListener("click", collapseAll);
    el.menuBtn.addEventListener("click", function () {
      if (document.body.classList.contains("drawer-open")) closeDrawer();
      else openDrawer();
    });
    el.drawBackdrop.addEventListener("click", closeDrawer);
    el.infoBtn.addEventListener("click", openInfo);
    el.infoClose.addEventListener("click", closeInfo);
    el.infoModal.addEventListener("click", function (event) {
      if (event.target === el.infoModal) closeInfo();
    });
    el.editBtn.addEventListener("click", toggleEditMode);
    el.editClose.addEventListener("click", closeEditor);
    el.editCancel.addEventListener("click", closeEditor);
    el.editSave.addEventListener("click", saveEditor);
    el.editRestore.addEventListener("click", restoreOriginal);
    el.editModal.addEventListener("click", function (event) {
      if (event.target === el.editModal) closeEditor();
    });
    el.presentBtn.addEventListener("click", togglePresent);
    el.printBtn.addEventListener("click", function () {
      window.print();
    });
    window.addEventListener("keydown", function (event) {
      if (event.key === "/" && !isTypingTarget(event.target)) {
        event.preventDefault();
        el.searchInput.focus();
        el.searchInput.select();
        return;
      }
      if (event.key !== "Escape") return;
      if (el.editModal.classList.contains("open")) {
        closeEditor();
        return;
      }
      if (el.infoModal.classList.contains("open")) {
        closeInfo();
        return;
      }
      if (document.body.classList.contains("presenting")) {
        document.body.classList.remove("presenting");
        el.presentBtn.textContent = "演示模式";
        return;
      }
      if (document.body.classList.contains("drawer-open")) {
        closeDrawer();
        return;
      }
      if (el.searchInput.value) {
        el.searchInput.value = "";
        state.q = "";
        renderTranscript();
        updateChrome();
        writeHash();
      }
    });
  }

  function init() {
    parseHash();
    el.searchInput.value = state.q;
    el.progressSwitch.checked = state.showProgress;
    renderScopeButtons();
    renderMiniStats();
    bindEvents();
    renderConvHeader();
    renderTranscript();
    updateChrome();
    initEditing();
  }

  init();
})();
