/* FolioDesk assignment editor + document settings + paginated preview.
   Feature parity with Kabbo's original AssignmentEditor.tsx /
   DocumentSettingsPanel.tsx, implemented with contenteditable +
   execCommand (no libraries, works offline). Content and settings
   autosave to localStorage on the student's device only. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var editor = $("editorBody");
  if (!editor) return;
  var DOC_KEY = "foliodesk:assignment:v1";
  var MM_PX = 96 / 25.4;
  var FONT_STACKS = {
    "Times New Roman": "'Times New Roman','Tinos',Times,serif",
    "Arial": "'Arial','Arimo',Helvetica,sans-serif",
    "Georgia": "Georgia,'Tinos',serif",
    "Courier New": "'Courier New','IBM Plex Mono',monospace"
  };
  var TEXT_COLORS = ["#000000", "#374151", "#386B42", "#1D4ED8",
                     "#047857", "#B91C1C", "#92400E", "#475569"];
  var HIGHLIGHTS = ["#FEF08A", "#BBF7D0", "#BFDBFE", "#FECACA", "#FDE68A", "#E5E7EB"];
  var DEFAULTS = {
    marginPreset: "standard", marginTopMm: 25.4, marginBottomMm: 25.4,
    marginLeftMm: 25.4, marginRightMm: 25.4,
    defaultFontFamily: "Times New Roman", defaultFontSizePt: 12,
    defaultLineHeight: 1.5, defaultParagraphSpacingPt: 8,
    showPageNumbers: true, pageNumberPosition: "bottom-center",
    skipCoverPageNumber: true, includeCoverPage: true
  };
  var STARTER = "<h1>Assignment Title</h1>" +
    "<p>Write your introduction here. Explain the topic, its background, " +
    "and what this assignment will cover.</p>" +
    "<h2>Main Discussion</h2>" +
    "<p>Develop your main points here with evidence, examples, and analysis.</p>" +
    "<h2>Conclusion</h2>" +
    "<p>Summarize your findings and state your final conclusion.</p>" +
    "<h2>References</h2><p>[1] Author, Title, Publisher, Year.</p>";

  var settings = Object.assign({}, DEFAULTS);
  var saveTimer = null, paginateTimer = null;
  var persistEnabled = true; // off while viewing a shared doc unsaved

  /* ---------- sanitizer: whitelist tags/attrs/styles ---------- */
  var OK_TAGS = { P:1, H1:1, H2:1, H3:1, B:1, STRONG:1, I:1, EM:1, U:1, S:1,
    STRIKE:1, SPAN:1, UL:1, OL:1, LI:1, TABLE:1, THEAD:1, TBODY:1, TR:1,
    TD:1, TH:1, HR:1, BR:1, IMG:1, DIV:1, BLOCKQUOTE:1, A:1 };
  var OK_STYLE = { "font-weight":1, "font-style":1, "text-decoration":1,
    "color":1, "background-color":1, "font-family":1, "font-size":1,
    "text-align":1, "line-height":1, "margin-left":1, "margin-bottom":1,
    "width":1, "display":1, "float":1 };
  function cleanStyle(style) {
    var out = [];
    String(style || "").split(";").forEach(function (decl) {
      var i = decl.indexOf(":");
      if (i < 0) return;
      var prop = decl.slice(0, i).trim().toLowerCase();
      var val = decl.slice(i + 1).trim();
      if (!OK_STYLE[prop]) return;
      if (/url\s*\(|expression|javascript:/i.test(val)) return;
      if (!/^[\w\s#.,%()'"+-]+$/.test(val)) return;
      out.push(prop + ": " + val);
    });
    return out.join("; ");
  }
  function sanitizeHtml(html) {
    var doc = new DOMParser().parseFromString(
      "<body>" + String(html || "") + "</body>", "text/html");
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 8) { child.remove(); return; }
        if (child.nodeType !== 1) return;
        var tag = child.tagName;
        if (!OK_TAGS[tag]) {
          // unwrap unknown tags, drop script/style/iframe content entirely
          if (/SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON/.test(tag)) {
            child.remove(); return;
          }
          walk(child);
          while (child.firstChild) node.insertBefore(child.firstChild, child);
          child.remove();
          return;
        }
        Array.prototype.slice.call(child.attributes).forEach(function (attr) {
          var name = attr.name.toLowerCase(), val = attr.value;
          var keep = false;
          if (name === "style") { child.setAttribute("style", cleanStyle(val)); keep = true; }
          if (tag === "IMG" && name === "src" &&
              (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(val) ||
               /^https:\/\//i.test(val))) keep = true;
          if (tag === "IMG" && name === "alt") keep = true;
          if (tag === "IMG" && name === "data-align" &&
              /^(left|center|right)$/.test(val)) keep = true;
          if ((tag === "TD" || tag === "TH") &&
              (name === "colspan" || name === "rowspan") && /^\d+$/.test(val)) keep = true;
          if (tag === "DIV" && name === "class" && val === "page-break") keep = true;
          if (tag === "A" && name === "href" && /^https?:\/\//i.test(val)) keep = true;
          if (!keep) child.removeAttribute(attr.name);
        });
        if (tag === "DIV" && child.className !== "page-break") {
          // plain div -> paragraph
          var p = doc.createElement("p");
          if (child.getAttribute("style")) p.setAttribute("style", child.getAttribute("style"));
          while (child.firstChild) p.appendChild(child.firstChild);
          node.replaceChild(p, child); walk(p); return;
        }
        walk(child);
      });
    })(doc.body);
    return doc.body.innerHTML;
  }
  function isEmptyHtml(html) {
    var tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return !tmp.textContent.trim() && !tmp.querySelector("img,table,hr");
  }

  /* ---------- persistence ---------- */
  function saveDoc() {
    if (!persistEnabled) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(DOC_KEY, JSON.stringify({
          html: editor.innerHTML, settings: settings
        }));
      } catch (e) { /* quota: keep editing, preview still works */ }
    }, 300);
  }
  function loadDoc() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(DOC_KEY) || "null"); } catch (e) {}
    if (data && data.settings) {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (data.settings[k] !== undefined) settings[k] = data.settings[k];
      });
    }
    editor.innerHTML = (data && data.html != null)
      ? sanitizeHtml(data.html) : STARTER;
    if (!editor.innerHTML.trim()) editor.innerHTML = "<p><br></p>";
  }

  /* ---------- tabs ---------- */
  function setTab(name) {
    document.body.dataset.tab = name;
    document.querySelectorAll("[data-tab-btn]").forEach(function (b) {
      b.setAttribute("aria-selected", b.dataset.tabBtn === name ? "true" : "false");
    });
    document.querySelectorAll("[data-panel]").forEach(function (p) {
      p.hidden = p.dataset.panel !== name;
    });
    if (window.FolioDeskUI) window.FolioDeskUI.applyZoom();
    if (name === "assignment") paginateSoon();
  }
  document.querySelectorAll("[data-tab-btn]").forEach(function (b) {
    b.addEventListener("click", function () { setTab(b.dataset.tabBtn); });
  });

  /* ---------- selection helpers ---------- */
  var savedRange = null;
  function saveSelection() {
    var sel = window.getSelection();
    if (sel.rangeCount && editor.contains(sel.anchorNode)) {
      savedRange = sel.getRangeAt(0).cloneRange();
    }
  }
  function restoreSelection() {
    editor.focus();
    if (savedRange) {
      var sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(savedRange);
    }
  }
  document.addEventListener("selectionchange", saveSelection);
  function exec(cmd, val) {
    restoreSelection();
    try { document.execCommand("styleWithCSS", false, true); } catch (e) {}
    document.execCommand(cmd, false, val || null);
    saveSelection(); onEdit();
  }
  function wrapSelection(style) {
    restoreSelection();
    var sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    var range = sel.getRangeAt(0);
    var span = document.createElement("span");
    Object.keys(style).forEach(function (k) { span.style[k] = style[k]; });
    try { range.surroundContents(span); }
    catch (e) {
      span.appendChild(range.extractContents());
      range.insertNode(span);
    }
    sel.removeAllRanges();
    var r = document.createRange(); r.selectNodeContents(span);
    sel.addRange(r); saveSelection(); onEdit();
  }
  function selectedBlocks() {
    restoreSelection();
    var sel = window.getSelection();
    if (!sel.rangeCount) return [];
    var range = sel.getRangeAt(0), blocks = [];
    editor.querySelectorAll("p,h1,h2,h3,li,blockquote").forEach(function (b) {
      if (range.intersectsNode(b)) blocks.push(b);
    });
    if (!blocks.length) {
      var n = sel.anchorNode;
      while (n && n !== editor && !/^(P|H1|H2|H3|LI)$/.test(n.nodeName)) n = n.parentNode;
      if (n && n !== editor) blocks.push(n);
    }
    return blocks;
  }

  /* ---------- toolbar ---------- */
  document.querySelectorAll("#editorToolbar [data-cmd]").forEach(function (btn) {
    btn.addEventListener("mousedown", function (e) { e.preventDefault(); });
    btn.addEventListener("click", function () {
      var cmd = btn.dataset.cmd;
      if (cmd === "overline") wrapSelection({ textDecoration: "overline" });
      else exec(cmd);
      refreshToolbar();
    });
  });
  $("tbStyle").addEventListener("change", function () {
    exec("formatBlock", this.value === "p" ? "P" : this.value.toUpperCase());
  });
  $("tbFont").addEventListener("change", function () {
    wrapSelection({ fontFamily: FONT_STACKS[this.value] || this.value });
  });
  $("tbSize").addEventListener("change", function () {
    wrapSelection({ fontSize: this.value });
  });
  $("tbLine").addEventListener("change", function () {
    if (!this.value) return;
    selectedBlocks().forEach(function (b) { b.style.lineHeight = this.value; }.bind(this));
    onEdit(); this.value = "";
  });
  $("tbPara").addEventListener("change", function () {
    if (this.value === "") return;
    var v = this.value;
    selectedBlocks().forEach(function (b) { b.style.marginBottom = v + "pt"; });
    onEdit(); this.value = "";
  });
  function colorPop(popId, btnId, swatchId, colors, apply) {
    var pop = $(popId);
    colors.forEach(function (hex) {
      var b = document.createElement("button");
      b.type = "button"; b.style.background = hex;
      b.title = hex; b.setAttribute("aria-label", "Set color " + hex);
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function () {
        $(swatchId).style.background = hex;
        pop.hidden = true; apply(hex);
      });
      pop.appendChild(b);
    });
    $(btnId).addEventListener("mousedown", function (e) { e.preventDefault(); });
    $(btnId).addEventListener("click", function () {
      var other = popId === "tbColorPop" ? $("tbHiPop") : $("tbColorPop");
      other.hidden = true; pop.hidden = !pop.hidden;
    });
  }
  colorPop("tbColorPop", "tbColorBtn", "tbColorSwatch", TEXT_COLORS, function (hex) {
    wrapSelection({ color: hex });
  });
  colorPop("tbHiPop", "tbHiBtn", "tbHiSwatch", HIGHLIGHTS, function (hex) {
    wrapSelection({ backgroundColor: hex });
  });
  document.addEventListener("click", function (e) {
    if (!e.target.closest(".tb-pop-wrap")) {
      $("tbColorPop").hidden = true; $("tbHiPop").hidden = true;
    }
  });
  function refreshToolbar() {
    ["bold", "italic", "underline", "strikeThrough"].forEach(function (cmd) {
      var btn = document.querySelector('[data-cmd="' + cmd + '"]');
      if (!btn) return;
      var on = false;
      try { on = document.queryCommandState(cmd); } catch (e) {}
      btn.classList.toggle("active", !!on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var blocks = selectedBlocksQuiet();
    if (blocks.length) {
      var tag = blocks[0].tagName.toLowerCase();
      $("tbStyle").value = /^h[123]$/.test(tag) ? tag : "p";
    }
  }
  function selectedBlocksQuiet() {
    var sel = window.getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) return [];
    var n = sel.anchorNode;
    while (n && n !== editor && !/^(P|H1|H2|H3|LI)$/.test(n.nodeName)) n = n.parentNode;
    return (n && n !== editor) ? [n] : [];
  }
  editor.addEventListener("keyup", refreshToolbar);
  editor.addEventListener("mouseup", refreshToolbar);

  /* insert: divider / page break / table / image */
  function insertHtml(html) {
    restoreSelection();
    document.execCommand("insertHTML", false, html);
    saveSelection(); onEdit();
  }
  $("tbDivider").addEventListener("click", function () {
    insertHtml("<hr><p><br></p>");
  });
  $("tbPageBreak").addEventListener("click", function () {
    insertHtml('<div class="page-break" contenteditable="false">— Page break —</div><p><br></p>');
  });
  var dialog = $("tbDialog");
  function showDialog(html) { dialog.innerHTML = html; dialog.hidden = false; }
  function hideDialog() { dialog.hidden = true; dialog.innerHTML = ""; }
  $("tbTable").addEventListener("click", function () {
    showDialog('<span>Table</span>' +
      '<label>Rows <input type="number" id="dlgRows" min="1" max="20" value="3"></label>' +
      '<label>Columns <input type="number" id="dlgCols" min="1" max="8" value="3"></label>' +
      '<button type="button" class="chip-btn" id="dlgTableGo">Insert table</button>' +
      '<button type="button" class="chip-btn" id="dlgCancel">Cancel</button>');
    $("dlgCancel").addEventListener("click", hideDialog);
    $("dlgTableGo").addEventListener("click", function () {
      var rows = Math.min(20, Math.max(1, parseInt($("dlgRows").value, 10) || 3));
      var cols = Math.min(8, Math.max(1, parseInt($("dlgCols").value, 10) || 3));
      var html = "<table><tbody>";
      for (var r = 0; r < rows; r++) {
        html += "<tr>";
        for (var c = 0; c < cols; c++) html += "<td>" + (r === 0 ? "<b>Heading</b>" : "Cell") + "</td>";
        html += "</tr>";
      }
      hideDialog();
      insertHtml(html + "</tbody></table><p><br></p>");
    });
  });
  $("tbImage").addEventListener("click", function () {
    showDialog('<button type="button" class="chip-btn" id="dlgImgFile">Choose image file</button>' +
      '<input type="url" id="dlgImgUrl" placeholder="or paste image URL (https://…)">' +
      '<button type="button" class="chip-btn" id="dlgImgGo">Insert from URL</button>' +
      '<button type="button" class="chip-btn" id="dlgCancel">Cancel</button>');
    $("dlgCancel").addEventListener("click", hideDialog);
    $("dlgImgFile").addEventListener("click", function () { $("imageFile").click(); });
    $("dlgImgGo").addEventListener("click", function () {
      var url = $("dlgImgUrl").value.trim();
      if (!/^https:\/\//i.test(url)) { $("dlgImgUrl").focus(); return; }
      hideDialog(); insertImage(url);
    });
  });
  $("imageFile").addEventListener("change", function () {
    var file = this.files && this.files[0];
    this.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { hideDialog(); insertImage(reader.result); };
    reader.readAsDataURL(file);
  });
  function insertImage(src) {
    insertHtml('<p style="text-align: center"><img src="' + src +
      '" alt="Assignment image" data-align="center" ' +
      'style="width: 70%; display: inline-block"></p><p><br></p>');
  }
  /* image select -> width/align bar */
  var selectedImg = null;
  editor.addEventListener("click", function (e) {
    if (e.target.tagName === "IMG") {
      selectedImg = e.target;
      $("imageBar").hidden = false;
    } else {
      selectedImg = null; $("imageBar").hidden = true;
    }
  });
  document.querySelectorAll("[data-imgw]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!selectedImg) return;
      selectedImg.style.width = b.dataset.imgw + "%";
      onEdit();
    });
  });
  document.querySelectorAll("[data-imga]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (!selectedImg) return;
      selectedImg.dataset.align = b.dataset.imga;
      var p = selectedImg.closest("p");
      if (p) p.style.textAlign = b.dataset.imga;
      onEdit();
    });
  });

  /* paste: sanitize */
  editor.addEventListener("paste", function (e) {
    e.preventDefault();
    var cd = e.clipboardData || window.clipboardData;
    var html = cd.getData("text/html");
    var text = cd.getData("text/plain");
    if (html) insertHtml(sanitizeHtml(html));
    else if (text) {
      var esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .split(/\n{2,}/).map(function (para) {
          return "<p>" + para.replace(/\n/g, "<br>") + "</p>";
        }).join("");
      insertHtml(esc);
    }
  });

  /* ---------- settings UI ---------- */
  var PRESETS = { standard: 25.4, narrow: 19, wide: 31.75 };
  function syncSettingsUi() {
    $("setMarginTop").value = settings.marginTopMm;
    $("setMarginBottom").value = settings.marginBottomMm;
    $("setMarginLeft").value = settings.marginLeftMm;
    $("setMarginRight").value = settings.marginRightMm;
    $("setFont").value = settings.defaultFontFamily;
    $("setSize").value = String(settings.defaultFontSizePt);
    $("setLine").value = String(settings.defaultLineHeight);
    $("setPara").value = String(settings.defaultParagraphSpacingPt);
    $("setIncludeCover").checked = settings.includeCoverPage;
    $("setShowNumbers").checked = settings.showPageNumbers;
    $("setSkipCover").checked = settings.skipCoverPageNumber;
    $("numberOptions").hidden = !settings.showPageNumbers;
    document.querySelectorAll("[data-preset]").forEach(function (b) {
      b.setAttribute("aria-pressed",
        b.dataset.preset === settings.marginPreset ? "true" : "false");
    });
    document.querySelectorAll("[data-pos]").forEach(function (b) {
      b.setAttribute("aria-pressed",
        b.dataset.pos === settings.pageNumberPosition ? "true" : "false");
    });
  }
  function settingsChanged() { saveDoc(); applyDocTypography(); paginateSoon(); }
  document.querySelectorAll("[data-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      var mm = PRESETS[b.dataset.preset];
      settings.marginPreset = b.dataset.preset;
      settings.marginTopMm = settings.marginBottomMm = mm;
      settings.marginLeftMm = settings.marginRightMm = mm;
      syncSettingsUi(); settingsChanged();
    });
  });
  [["setMarginTop", "marginTopMm"], ["setMarginBottom", "marginBottomMm"],
   ["setMarginLeft", "marginLeftMm"], ["setMarginRight", "marginRightMm"]
  ].forEach(function (pair) {
    $(pair[0]).addEventListener("change", function () {
      var v = Math.max(10, Math.min(45, parseFloat(this.value) || 25.4));
      settings[pair[1]] = v; this.value = v;
      settings.marginPreset = "custom";
      document.querySelectorAll("[data-preset]").forEach(function (b) {
        b.setAttribute("aria-pressed", "false");
      });
      settingsChanged();
    });
  });
  $("setFont").addEventListener("change", function () {
    settings.defaultFontFamily = this.value; settingsChanged();
  });
  $("setSize").addEventListener("change", function () {
    settings.defaultFontSizePt = parseInt(this.value, 10); settingsChanged();
  });
  $("setLine").addEventListener("change", function () {
    settings.defaultLineHeight = parseFloat(this.value); settingsChanged();
  });
  $("setPara").addEventListener("change", function () {
    settings.defaultParagraphSpacingPt = parseInt(this.value, 10); settingsChanged();
  });
  $("setIncludeCover").addEventListener("change", function () {
    settings.includeCoverPage = this.checked; settingsChanged();
  });
  $("setShowNumbers").addEventListener("change", function () {
    settings.showPageNumbers = this.checked;
    $("numberOptions").hidden = !this.checked; settingsChanged();
  });
  $("setSkipCover").addEventListener("change", function () {
    settings.skipCoverPageNumber = this.checked; settingsChanged();
  });
  document.querySelectorAll("[data-pos]").forEach(function (b) {
    b.addEventListener("click", function () {
      settings.pageNumberPosition = b.dataset.pos;
      syncSettingsUi(); settingsChanged();
    });
  });
  $("resetDocBtn").addEventListener("click", function () {
    if (!window.confirm("Reset document? This clears your cover details " +
        "and assignment content and restores the starter outline.")) return;
    settings = Object.assign({}, DEFAULTS);
    editor.innerHTML = STARTER;
    syncSettingsUi(); saveDoc(); applyDocTypography(); paginateSoon();
    if (window.FolioDeskUI) window.FolioDeskUI.resetCover();
  });

  function applyDocTypography() {
    editor.style.fontFamily = FONT_STACKS[settings.defaultFontFamily];
    editor.style.fontSize = (settings.defaultFontSizePt * 96 / 72) + "px";
    editor.style.lineHeight = settings.defaultLineHeight;
  }

  /* ---------- pagination into A4 preview pages ---------- */
  var measureBox = null;
  function contentDims() {
    return {
      w: 794 - (settings.marginLeftMm + settings.marginRightMm) * MM_PX,
      h: 1123 - (settings.marginTopMm + settings.marginBottomMm) * MM_PX -
         (settings.showPageNumbers ? 26 : 6)
    };
  }
  function styleDocBody(el, scaleU) {
    el.style.fontFamily = FONT_STACKS[settings.defaultFontFamily];
    el.style.fontSize = "calc(" + (settings.defaultFontSizePt * 96 / 72) +
      " * var(--u))";
    el.style.lineHeight = settings.defaultLineHeight;
    el.style.padding =
      "calc(" + settings.marginTopMm * MM_PX + " * var(--u)) " +
      "calc(" + settings.marginRightMm * MM_PX + " * var(--u)) " +
      "calc(" + settings.marginBottomMm * MM_PX + " * var(--u)) " +
      "calc(" + settings.marginLeftMm * MM_PX + " * var(--u))";
    if (scaleU) el.style.setProperty("--u", scaleU);
  }
  function getMeasureBox() {
    if (!measureBox) {
      measureBox = document.createElement("div");
      measureBox.className = "doc-body";
      measureBox.style.cssText = "position:absolute;left:-9999px;top:0;" +
        "visibility:hidden;--u:1px;padding:0;";
      document.body.appendChild(measureBox);
    }
    var d = contentDims();
    measureBox.style.width = d.w + "px";
    measureBox.style.fontFamily = FONT_STACKS[settings.defaultFontFamily];
    measureBox.style.fontSize = (settings.defaultFontSizePt * 96 / 72) + "px";
    measureBox.style.lineHeight = settings.defaultLineHeight;
    return measureBox;
  }
  function blockHeight(el) {
    var box = getMeasureBox();
    box.innerHTML = "";
    var clone = el.cloneNode(true);
    box.appendChild(clone);
    var cs = getComputedStyle(clone);
    return clone.offsetHeight + parseFloat(cs.marginTop || 0) +
      parseFloat(cs.marginBottom || 0);
  }
  function trimClone(el, keepChars, fromStart) {
    // clone el keeping only first (or last) keepChars text characters
    var clone = el.cloneNode(true);
    var walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    var nodes = [], total = 0, n;
    while ((n = walker.nextNode())) { nodes.push(n); total += n.nodeValue.length; }
    var budget = keepChars;
    if (fromStart) {
      nodes.forEach(function (node) {
        if (budget <= 0) node.nodeValue = "";
        else if (node.nodeValue.length > budget) {
          node.nodeValue = node.nodeValue.slice(0, budget); budget = 0;
        } else budget -= node.nodeValue.length;
      });
    } else {
      var skip = total - keepChars;
      nodes.forEach(function (node) {
        if (skip >= node.nodeValue.length) { skip -= node.nodeValue.length; node.nodeValue = ""; }
        else if (skip > 0) { node.nodeValue = node.nodeValue.slice(skip); skip = 0; }
      });
    }
    return clone;
  }
  function splitTextBlock(el, maxH) {
    // returns [firstPart, rest] or null if cannot split usefully
    var total = el.textContent.length;
    if (total < 20) return null;
    var lo = 1, hi = total, best = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      var part = trimClone(el, mid, true);
      if (blockHeight(part) <= maxH) { best = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (best < 10 || best >= total) return null;
    // back up to a word boundary
    var text = el.textContent;
    var cut = text.lastIndexOf(" ", best);
    if (cut > best * 0.6) best = cut;
    return [trimClone(el, best, true), trimClone(el, total - best, false)];
  }
  function editorBlocks() {
    var blocks = [];
    Array.prototype.forEach.call(editor.childNodes, function (node) {
      if (node.nodeType === 3) {
        if (node.nodeValue.trim()) {
          var p = document.createElement("p");
          p.textContent = node.nodeValue; blocks.push(p);
        }
      } else if (node.nodeType === 1) blocks.push(node);
    });
    if (!blocks.length) {
      var empty = document.createElement("p"); empty.innerHTML = "<br>";
      blocks.push(empty);
    }
    return blocks;
  }
  function paginate() {
    var dims = contentDims();
    var pages = [[]], used = 0;
    var queue = editorBlocks().slice();
    var guard = 0;
    while (queue.length && guard++ < 4000) {
      var block = queue.shift();
      if (block.classList && block.classList.contains("page-break")) {
        if (pages[pages.length - 1].length) { pages.push([]); used = 0; }
        continue;
      }
      var h = blockHeight(block);
      if (used + h <= dims.h || used === 0 && h <= dims.h) {
        pages[pages.length - 1].push(block.cloneNode(true)); used += h;
      } else if (h > dims.h || used > 0) {
        var avail = dims.h - used;
        var split = null;
        if (/^(P|H1|H2|H3|LI|BLOCKQUOTE)$/.test(block.tagName) && avail > 40) {
          split = splitTextBlock(block, avail);
        }
        if (split) {
          pages[pages.length - 1].push(split[0]);
          pages.push([]); used = 0;
          queue.unshift(split[1]);
        } else if (used > 0) {
          pages.push([]); used = 0; queue.unshift(block);
        } else {
          // single oversize block (huge table/image): own page, scaled by CSS
          pages[pages.length - 1].push(block.cloneNode(true));
          pages.push([]); used = 0;
        }
      }
    }
    if (pages.length > 1 && !pages[pages.length - 1].length) pages.pop();
    return pages;
  }
  function hasBody() { return !isEmptyHtml(editor.innerHTML); }
  function renderPreview() {
    var stack = $("pageStack");
    stack.querySelectorAll(".doc-wrap").forEach(function (w) { w.remove(); });
    var coverWrap = $("sheetWrap");
    coverWrap.hidden = !settings.includeCoverPage;
    var pages = (hasBody() || !settings.includeCoverPage) ? paginate() : [];
    var total = pages.length + (settings.includeCoverPage ? 1 : 0);
    pages.forEach(function (blocks, i) {
      var wrap = document.createElement("div");
      wrap.className = "sheet-wrap doc-wrap";
      var sheet = document.createElement("article");
      sheet.className = "doc-sheet";
      sheet.setAttribute("aria-label", "Assignment page " + (i + 1));
      var body = document.createElement("div");
      body.className = "doc-body";
      styleDocBody(body);
      blocks.forEach(function (b) { body.appendChild(b); });
      sheet.appendChild(body);
      if (settings.showPageNumbers) {
        var physical = i + (settings.includeCoverPage ? 2 : 1);
        var display = (settings.includeCoverPage &&
          settings.skipCoverPageNumber) ? physical - 1 : physical;
        var pn = document.createElement("div");
        pn.className = "doc-page-number " +
          (settings.pageNumberPosition === "bottom-right" ? "right" : "center");
        pn.style.setProperty("--pn-right",
          "calc(" + settings.marginRightMm * MM_PX + " * var(--u))");
        pn.textContent = display;
        sheet.appendChild(pn);
      }
      wrap.appendChild(sheet);
      stack.appendChild(wrap);
    });
    // cover page number (when not skipped)
    var oldPn = coverWrap.querySelector(".doc-page-number");
    if (oldPn) oldPn.remove();
    if (settings.includeCoverPage && settings.showPageNumbers &&
        !settings.skipCoverPageNumber) {
      var cpn = document.createElement("div");
      cpn.className = "doc-page-number " +
        (settings.pageNumberPosition === "bottom-right" ? "right" : "center");
      cpn.style.setProperty("--u", "calc(100cqw / 794)");
      cpn.style.setProperty("--pn-right",
        "calc(" + settings.marginRightMm * MM_PX + " * var(--u))");
      cpn.textContent = "1";
      $("sheet").appendChild(cpn);
    }
    if (window.FolioDeskUI) window.FolioDeskUI.applyZoom();
    updatePageLabel();
    return total;
  }
  function paginateSoon() {
    clearTimeout(paginateTimer);
    paginateTimer = setTimeout(renderPreview, 250);
  }

  /* ---------- page nav ---------- */
  function visibleWraps() {
    return Array.prototype.filter.call(
      document.querySelectorAll("#pageStack .sheet-wrap"),
      function (w) { return !w.hidden; });
  }
  function currentPageIndex() {
    var vp = $("previewViewport"), wraps = visibleWraps();
    var mid = vp.scrollTop + vp.clientHeight / 2, best = 0, bestDist = 1e9;
    var vpRect = vp.getBoundingClientRect();
    wraps.forEach(function (w, i) {
      var r = w.getBoundingClientRect();
      var center = vp.scrollTop + (r.top - vpRect.top) + r.height / 2;
      var d = Math.abs(center - mid);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    return best;
  }
  function updatePageLabel() {
    var wraps = visibleWraps();
    $("pageLabel").textContent = "Page " + (currentPageIndex() + 1) +
      " / " + Math.max(1, wraps.length);
  }
  function gotoPage(i) {
    var wraps = visibleWraps();
    if (!wraps.length) return;
    i = Math.max(0, Math.min(wraps.length - 1, i));
    var vp = $("previewViewport");
    var r = wraps[i].getBoundingClientRect();
    var top = vp.scrollTop + (r.top - vp.getBoundingClientRect().top) - 24;
    vp.scrollTo({ top: top, behavior: "smooth" });
    setTimeout(updatePageLabel, 350);
  }
  $("pagePrev").addEventListener("click", function () { gotoPage(currentPageIndex() - 1); });
  $("pageNext").addEventListener("click", function () { gotoPage(currentPageIndex() + 1); });
  $("previewViewport").addEventListener("scroll", function () {
    requestAnimationFrame(updatePageLabel);
  });

  /* ---------- structured blocks for PDF ---------- */
  function parseColor(str) {
    if (!str) return null;
    var m = String(str).match(/#([0-9a-f]{6})/i);
    if (m) {
      var n = parseInt(m[1], 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    m = String(str).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) return [m[1] / 255, m[2] / 255, m[3] / 255];
    return null;
  }
  function familyName(stack) {
    if (!stack) return null;
    if (/Courier/i.test(stack)) return "Courier New";
    if (/Georgia/i.test(stack)) return "Georgia";
    if (/Arial|Helvetica/i.test(stack)) return "Arial";
    if (/Times/i.test(stack)) return "Times New Roman";
    return null;
  }
  function collectRuns(node, inherited, runs) {
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (child.nodeType === 3) {
        if (child.nodeValue) {
          runs.push(Object.assign({}, inherited, { text: child.nodeValue }));
        }
        return;
      }
      if (child.nodeType !== 1) return;
      var next = Object.assign({}, inherited);
      var tag = child.tagName, st = child.style || {};
      if (tag === "B" || tag === "STRONG") next.bold = true;
      if (tag === "I" || tag === "EM") next.italic = true;
      if (tag === "U") next.underline = true;
      if (tag === "S" || tag === "STRIKE") next.strike = true;
      if (st.fontWeight && (st.fontWeight === "bold" ||
          parseInt(st.fontWeight, 10) >= 600)) next.bold = true;
      if (st.fontStyle === "italic") next.italic = true;
      if (st.textDecoration) {
        if (/underline/.test(st.textDecoration)) next.underline = true;
        if (/line-through/.test(st.textDecoration)) next.strike = true;
        if (/overline/.test(st.textDecoration)) next.overline = true;
      }
      if (st.color) next.color = parseColor(st.color);
      if (st.backgroundColor) next.highlight = parseColor(st.backgroundColor);
      if (st.fontFamily) next.fontFamily = familyName(st.fontFamily);
      if (st.fontSize) {
        var pt = parseFloat(st.fontSize);
        if (/px/.test(st.fontSize)) pt = pt * 72 / 96;
        if (pt) next.fontSizePt = pt;
      }
      if (tag === "BR") { runs.push(Object.assign({}, next, { text: "\n" })); return; }
      if (tag === "A") { collectRuns(child, next, runs); return; }
      collectRuns(child, next, runs);
    });
    return runs;
  }
  function blockModel(block, listCtx) {
    var tag = block.tagName;
    if (block.classList && block.classList.contains("page-break")) {
      return { type: "break" };
    }
    if (tag === "HR") return { type: "hr" };
    var img = tag === "IMG" ? block : block.querySelector(":scope > img");
    var st = block.style || {};
    var base = {
      align: st.textAlign || "left",
      lineHeight: parseFloat(st.lineHeight) || null,
      spaceAfterPt: st.marginBottom ? parseFloat(st.marginBottom) : null,
      indentMm: st.marginLeft ? parseFloat(st.marginLeft) * 25.4 / 96 : 0
    };
    if (img && !block.textContent.trim()) {
      var wPct = parseFloat((img.style || {}).width) || 70;
      return Object.assign(base, {
        type: "image", src: img.getAttribute("src"),
        widthPct: Math.min(100, wPct),
        align: img.dataset.align || base.align || "center"
      });
    }
    if (tag === "TABLE") {
      var rows = [];
      block.querySelectorAll("tr").forEach(function (tr) {
        var cells = [];
        tr.querySelectorAll("td,th").forEach(function (td) {
          cells.push({
            runs: collectRuns(td, {}, []),
            header: td.tagName === "TH"
          });
        });
        if (cells.length) rows.push(cells);
      });
      return Object.assign(base, { type: "table", rows: rows });
    }
    if (tag === "UL" || tag === "OL") {
      var items = [];
      Array.prototype.forEach.call(block.children, function (li, i) {
        if (li.tagName !== "LI") return;
        var nested = li.querySelector(":scope > ul, :scope > ol");
        var clone = li.cloneNode(true);
        clone.querySelectorAll("ul,ol").forEach(function (n) { n.remove(); });
        items.push(Object.assign({}, base, {
          type: "li", ordered: tag === "OL", index: i + 1,
          runs: collectRuns(clone, {}, [])
        }));
        if (nested) {
          var sub = blockModel(nested, null);
          (sub.items || []).forEach(function (s) {
            s.indentMm = (s.indentMm || 0) + 8.5; items.push(s);
          });
        }
      });
      return { type: "list", items: items };
    }
    var type = /^H[123]$/.test(tag) ? tag.toLowerCase() : "p";
    return Object.assign(base, {
      type: type, runs: collectRuns(block, {}, [])
    });
  }
  function documentModel() {
    var blocks = [];
    editorBlocks().forEach(function (b) {
      var m = blockModel(b, null);
      if (m.type === "list") blocks.push.apply(blocks, m.items);
      else blocks.push(m);
    });
    return {
      blocks: blocks, hasBody: hasBody(),
      settings: Object.assign({}, settings)
    };
  }

  /* ---------- edit lifecycle ---------- */
  function onEdit() {
    editor.classList.toggle("is-empty", isEmptyHtml(editor.innerHTML));
    var words = editor.textContent.trim()
      ? editor.textContent.trim().split(/\s+/).length : 0;
    $("wordCount").textContent = words + (words === 1 ? " word" : " words");
    saveDoc(); paginateSoon();
  }
  editor.addEventListener("input", onEdit);

  /* ---------- init ---------- */
  loadDoc();
  syncSettingsUi();
  applyDocTypography();
  onEdit();
  renderPreview();

  window.FolioDeskDoc = {
    documentModel: documentModel,
    settings: function () { return Object.assign({}, settings); },
    setTab: setTab,
    renderPreview: renderPreview,
    sanitizeHtml: sanitizeHtml,
    getState: function () {
      return { html: editor.innerHTML, settings: Object.assign({}, settings) };
    },
    applyState: function (data, persist) {
      if (!data) return;
      if (data.settings) {
        Object.keys(DEFAULTS).forEach(function (k) {
          if (data.settings[k] !== undefined) settings[k] = data.settings[k];
        });
      }
      if (data.html != null) editor.innerHTML = sanitizeHtml(data.html);
      if (!editor.innerHTML.trim()) editor.innerHTML = "<p><br></p>";
      syncSettingsUi(); applyDocTypography();
      editor.classList.toggle("is-empty", isEmptyHtml(editor.innerHTML));
      var words = editor.textContent.trim()
        ? editor.textContent.trim().split(/\s+/).length : 0;
      $("wordCount").textContent = words + (words === 1 ? " word" : " words");
      renderPreview();
      if (persist) { persistEnabled = true; saveDoc(); }
    },
    setPersistEnabled: function (on) { persistEnabled = !!on; },
    persistNow: function () {
      persistEnabled = true; clearTimeout(saveTimer);
      try {
        localStorage.setItem(DOC_KEY, JSON.stringify({
          html: editor.innerHTML, settings: settings
        }));
      } catch (e) {}
    },
    _setHtml: function (html) { editor.innerHTML = sanitizeHtml(html); onEdit(); }
  };
})();
