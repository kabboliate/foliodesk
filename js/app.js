/* FolioDesk editor logic. No accounts, no tracking, no network calls.
   Personal details persist in localStorage on the student's own device. */
(function () {
  "use strict";
  var DATA = window.FOLIODESK_DATA;
  var STORAGE_KEY = "foliodesk:student:v1";
  var REMEMBERED = ["department", "studentName", "studentId", "level", "term",
                    "teacherName", "designation"];
  var $ = function (id) { return document.getElementById(id); };
  var fields = {};
  ["university", "template", "department", "studentName", "studentId", "level", "term",
   "courseTitle", "courseCode", "assignmentNo", "assignmentTitle", "submissionDate",
   "teacherName", "designation"].forEach(function (id) { fields[id] = $(id); });

  function currentUniversity() {
    return DATA.universities.find(function (u) { return u.id === fields.university.value; })
      || DATA.universities[0];
  }
  function currentDepartment() {
    var uni = currentUniversity();
    return uni.departments.find(function (d) { return d.slug === fields.department.value; })
      || uni.departments[0];
  }
  function fillSelect(select, items, valueKey, labelKey) {
    select.innerHTML = "";
    items.forEach(function (item) {
      var opt = document.createElement("option");
      opt.value = item[valueKey]; opt.textContent = item[labelKey];
      select.appendChild(opt);
    });
  }
  function refreshUniversityOptions() {
    var uni = currentUniversity();
    fillSelect(fields.template, uni.templates, "id", "name");
    fillSelect(fields.department, uni.departments, "slug", "name");
    $("sheetCrest").src = uni.crest;
    $("sheetCrest").alt = uni.crestAlt;
    $("sheetUni").innerHTML = "";
    uni.universityLines.forEach(function (line) {
      var d = document.createElement("div");
      d.textContent = line;
      $("sheetUni").appendChild(d);
    });
    $("sheetHeading").textContent = uni.headingText;
    $("sheetSubmittedBy").textContent = uni.submittedByHeading;
    $("sheetSubmittedTo").textContent = uni.submittedToHeading;
  }
  var CHIP_LABELS = { english: "English", economics: "Economics", math: "Mathematics",
    physics: "Physics", chemistry: "Chemistry", law: "Law", sociology: "Sociology" };
  function buildDeptLinks() {
    var wrap = $("deptLinks");
    DATA.universities[0].departments.forEach(function (d) {
      var a = document.createElement("a");
      a.href = "?dept=" + d.slug;
      a.textContent = CHIP_LABELS[d.slug] || d.short;
      a.title = d.name + " cover page";
      a.dataset.dept = d.slug;
      a.addEventListener("click", function (e) {
        e.preventDefault();
        fields.department.value = d.slug;
        try { history.replaceState(null, "", "?dept=" + d.slug); } catch (err) {}
        save(); render();
      });
      wrap.appendChild(a);
    });
  }
  var MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  function dateLabel() {
    // Original formatDateReadable: "1 January 2027" (no leading zero).
    var v = fields.submissionDate.value;
    if (!v) return "";
    var parts = v.split("-");
    if (parts.length !== 3) return v;
    var monthIdx = parseInt(parts[1], 10) - 1;
    var day = parseInt(parts[2], 10);
    if (monthIdx < 0 || monthIdx > 11 || !isFinite(day)) return v;
    return day + " " + MONTHS[monthIdx] + " " + parts[0];
  }
  function state() {
    var uni = currentUniversity(), dept = currentDepartment();
    return {
      universityName: uni.name,
      universityShort: uni.shortName,
      departmentName: dept.name,
      departmentShort: dept.short,
      courseTitle: fields.courseTitle.value.trim(),
      courseCode: fields.courseCode.value.trim(),
      assignmentNo: fields.assignmentNo.value.trim(),
      assignmentTitle: fields.assignmentTitle.value.trim(),
      studentName: fields.studentName.value.trim(),
      studentId: fields.studentId.value.trim(),
      level: fields.level.value, term: fields.term.value,
      levelTerm: fields.level.value + "-" + fields.term.value,
      dateLabel: dateLabel(),
      teacherName: fields.teacherName.value.trim(),
      designation: fields.designation.value.trim(),
      signature: uni.signature,
      universityLines: uni.universityLines,
      headingText: uni.headingText,
      submittedByHeading: uni.submittedByHeading,
      submittedToHeading: uni.submittedToHeading
    };
  }
  function render() {
    var s = state();
    document.querySelectorAll("[data-bind]").forEach(function (el) {
      var v = s[el.getAttribute("data-bind")] || "";
      var row = el.getAttribute("data-row");
      // Original: "Label: value"; empty values stay blank (no dash).
      el.textContent = row ? row + ": " + v : v;
    });
    document.querySelectorAll("#deptLinks a").forEach(function (a) {
      if (a.dataset.dept === fields.department.value) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
    updateSummaries(s);
  }
  var persistEnabled = true;
  function save() {
    if (!persistEnabled) return; // shared doc: don't overwrite visitor's save
    var data = {};
    REMEMBERED.forEach(function (id) { data[id] = fields[id].value; });
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
  }
  function restore() {
    var data = null;
    try { data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (e) {}
    if (!data) return false;
    REMEMBERED.forEach(function (id) {
      if (data[id] != null) fields[id].value = data[id];
    });
    if (!currentUniversity().departments.some(function (d) {
      return d.slug === fields.department.value;
    })) fields.department.value = "cse";
    return true;
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") +
      "-" + String(d.getDate()).padStart(2, "0");
  }
  function filename(s) {
    // Original pdfExporter naming: assignment name, else course code,
    // else BAUST_Assignment; spaces become underscores.
    var safe = (s.assignmentTitle || s.courseCode || "BAUST_Assignment")
      .replace(/[^a-zA-Z0-9_\-\s]+/g, "").trim().replace(/\s+/g, "_").slice(0, 64);
    return (safe || "Academic_Document") + ".pdf";
  }

  var crestCache = null;
  function loadCrest() {
    if (crestCache) return Promise.resolve(crestCache);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement("canvas");
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          var ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0);
          var px = ctx.getImageData(0, 0, c.width, c.height);
          crestCache = { width: c.width, height: c.height, rgba: px.data };
        } catch (e) { crestCache = null; }
        resolve(crestCache);
      };
      img.onerror = function () { resolve(null); };
      img.src = currentUniversity().crest;
    });
  }
  function decodeImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () {
        try {
          var scale = Math.min(1, 1200 / img.naturalWidth);
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * scale));
          c.height = Math.max(1, Math.round(img.naturalHeight * scale));
          var ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, c.width, c.height);
          var px = ctx.getImageData(0, 0, c.width, c.height);
          resolve({ width: c.width, height: c.height, rgba: px.data });
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }
  function download() {
    var s = state();
    s.docTitle = s.universityShort + " Assignment" +
      (s.courseCode ? " - " + s.courseCode : "");
    var doc = window.FolioDeskDoc ? window.FolioDeskDoc.documentModel() : null;
    var imgJobs = [];
    if (doc) doc.blocks.forEach(function (b) {
      if (b.type === "image" && b.src) {
        imgJobs.push(decodeImage(b.src).then(function (rgba) { b.rgba = rgba; }));
      }
    });
    return Promise.all([loadCrest()].concat(imgJobs)).then(function (res) {
      return window.FolioPdf.buildPdf(s, res[0], doc);
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: "application/pdf" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename(s);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    });
  }
  var KEY_FIELDS = [
    ["studentName", "student name"], ["studentId", "student ID"],
    ["courseTitle", "course title"], ["courseCode", "course code"],
    ["assignmentTitle", "assignment title"], ["teacherName", "teacher name"]
  ];
  function requestDownload() {
    var missing = KEY_FIELDS.filter(function (k) { return !fields[k[0]].value.trim(); });
    if (missing.length) {
      $("warningText").textContent = "Still empty: " +
        missing.map(function (k) { return k[1]; }).join(", ") +
        ". Those will be blank on the cover.";
      $("warning").hidden = false;
      $("downloadAnyway").focus();
      return;
    }
    $("warning").hidden = true;
    download();
  }

  /* Accordion sections: one open at a time, Continue advances. */
  var ACC_FIELDS = {
    university: "department", details: "studentName",
    assignment: "courseTitle", submitted: "teacherName"
  };
  function openSection(name, focusFirst) {
    document.querySelectorAll(".acc").forEach(function (sec) {
      var open = sec.dataset.acc === name;
      sec.querySelector(".acc-btn").setAttribute("aria-expanded", open ? "true" : "false");
      sec.querySelector(".acc-body").hidden = !open;
    });
    if (focusFirst && ACC_FIELDS[name]) fields[ACC_FIELDS[name]].focus();
  }
  function sectionOf(fieldId) {
    var el = fields[fieldId];
    var sec = el && el.closest(".acc");
    return sec ? sec.dataset.acc : "details";
  }
  function updateSummaries(s) {
    var set = function (name, text) {
      var el = document.querySelector('[data-summary="' + name + '"]');
      if (el) el.textContent = text || "";
    };
    set("university", s.departmentShort);
    set("details", s.studentName || s.studentId);
    set("assignment", s.courseCode || s.assignmentTitle);
    set("submitted", s.teacherName);
  }

  /* Preview zoom: scale the sheet wrapper only; cover internals untouched.
     Fit = whole A4 page visible in the pane. Zoom steps resize the wrapper
     width, the pane scrolls internally (page stack holds future pages). */
  var zoomMode = "fit", zoomLevel = 1;
  function fitWidth() {
    var vp = $("previewViewport");
    var availW = vp.clientWidth - 48, availH = vp.clientHeight - 48;
    return Math.max(240, Math.min(availW, availH * 794 / 1123, 860));
  }
  function applyZoom() {
    var w = fitWidth() * (zoomMode === "fit" ? 1 : zoomLevel);
    document.querySelectorAll("#pageStack .sheet-wrap").forEach(function (wrap) {
      wrap.style.width = Math.round(w) + "px";
    });
    $("zoomLabel").textContent = zoomMode === "fit" ? "Fit" : Math.round(zoomLevel * 100) + "%";
  }
  function setZoom(level) {
    zoomMode = "manual";
    zoomLevel = Math.min(2.5, Math.max(0.4, level));
    applyZoom();
  }

  /* Init */
  fillSelect(fields.university, DATA.universities, "id", "name");
  refreshUniversityOptions();
  fields.department.value = "cse";
  buildDeptLinks();
  fields.submissionDate.value = today();
  restore();
  var params = new URLSearchParams(location.search);
  var deptParam = params.get("dept");
  if (deptParam && currentUniversity().departments.some(function (d) { return d.slug === deptParam; })) {
    fields.department.value = deptParam;
  }
  if (params.has("demo")) { // sample data for screenshots/QA: ?demo
    fields.department.value = "cse";
    fields.studentName.value = "Md. Tanvir Hasan";
    fields.studentId.value = "210101001";
    fields.level.value = "2"; fields.term.value = "1";
    fields.courseTitle.value = "Digital Logic Design";
    fields.courseCode.value = "CSE-2101";
    fields.assignmentNo.value = "01";
    fields.assignmentTitle.value = "Introduction to Logic Gates";
    fields.teacherName.value = "Dr. Farhana Rahman";
    fields.designation.value = "Assistant Professor";
    save();
  }
  render();
  applyZoom();

  Object.keys(fields).forEach(function (id) {
    fields[id].addEventListener("input", function () { save(); render(); });
    fields[id].addEventListener("change", function () { save(); render(); });
  });
  fields.university.addEventListener("change", function () {
    refreshUniversityOptions(); save(); render();
  });
  $("resetBtn").addEventListener("click", function () {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    ["studentName", "studentId", "courseTitle", "courseCode", "assignmentNo",
     "assignmentTitle", "teacherName", "designation"].forEach(function (id) {
      fields[id].value = "";
    });
    fields.level.value = "2"; fields.term.value = "1";
    fields.submissionDate.value = today();
    $("warning").hidden = true;
    render();
    setView("edit");
    openSection("details", true);
  });
  $("downloadBtn").addEventListener("click", requestDownload);
  $("stickyDownload").addEventListener("click", requestDownload);
  $("downloadAnyway").addEventListener("click", function () {
    $("warning").hidden = true; download();
  });
  $("fillFirst").addEventListener("click", function () {
    $("warning").hidden = true;
    setView("edit");
    var first = KEY_FIELDS.find(function (k) { return !fields[k[0]].value.trim(); });
    if (first) { openSection(sectionOf(first[0])); fields[first[0]].focus(); }
  });
  function doPrint() { setView("preview"); setTimeout(function () { window.print(); }, 60); }
  $("printBtn").addEventListener("click", doPrint);
  $("stickyPrint").addEventListener("click", doPrint);

  function setView(view) {
    document.body.dataset.view = view;
    $("tabEdit").setAttribute("aria-selected", view === "edit" ? "true" : "false");
    $("tabPreview").setAttribute("aria-selected", view === "preview" ? "true" : "false");
  }
  document.body.dataset.view = "edit";
  function toggleTo(view) {
    setView(view);
    if (view === "preview") requestAnimationFrame(applyZoom);
  }
  document.querySelectorAll(".acc-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var sec = btn.closest(".acc");
      var isOpen = btn.getAttribute("aria-expanded") === "true";
      if (isOpen) {
        btn.setAttribute("aria-expanded", "false");
        sec.querySelector(".acc-body").hidden = true;
      } else openSection(sec.dataset.acc);
    });
  });
  document.querySelectorAll("[data-next]").forEach(function (btn) {
    btn.addEventListener("click", function () { openSection(btn.dataset.next, true); });
  });
  $("zoomIn").addEventListener("click", function () {
    setZoom((zoomMode === "fit" ? 1 : zoomLevel) * 1.25);
  });
  $("zoomOut").addEventListener("click", function () {
    setZoom((zoomMode === "fit" ? 1 : zoomLevel) / 1.25);
  });
  $("zoomFit").addEventListener("click", function () { zoomMode = "fit"; applyZoom(); });
  /* Ctrl+wheel over the preview = zoom (anchored at cursor; trackpad
     pinch sends ctrlKey wheel too). Plain wheel scrolls normally. */
  $("previewViewport").addEventListener("wheel", function (e) {
    if (!e.ctrlKey) return; // plain scroll, even over the page
    e.preventDefault();
    var vp = $("previewViewport");
    var wrap = e.target.closest(".sheet-wrap") ||
      document.querySelector("#pageStack .sheet-wrap");
    if (!wrap) return;
    var rect = wrap.getBoundingClientRect();
    var px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    var py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    var delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? vp.clientHeight : 1);
    var current = zoomMode === "fit" ? 1 : zoomLevel;
    setZoom(current * Math.exp(-delta * 0.0015));
    var next = wrap.getBoundingClientRect();
    vp.scrollLeft += (next.left + px * next.width) - e.clientX;
    vp.scrollTop += (next.top + py * next.height) - e.clientY;
  }, { passive: false });
  window.addEventListener("keydown", function (e) {
    if (e.key === "Control") document.body.classList.add("ctrl-down");
  });
  window.addEventListener("keyup", function (e) {
    if (e.key === "Control") document.body.classList.remove("ctrl-down");
  });
  window.addEventListener("blur", function () {
    document.body.classList.remove("ctrl-down");
  });

  /* Sidebar drag-resize: handle on right edge, persisted, all tabs.
     Double-click resets to per-tab defaults (400 / Assignment 540). */
  var SIDEBAR_KEY = "foliodesk.sidebarW";
  var appEl = document.querySelector(".app"), resizer = $("sidebarResizer");
  function clampSidebar(w) {
    return Math.round(Math.min(760, Math.max(340,
      Math.min(w, window.innerWidth - 300))));
  }
  function applySidebar(w, persist) {
    w = clampSidebar(w);
    appEl.style.setProperty("--sidebar-w", w + "px");
    resizer.setAttribute("aria-valuenow", w);
    if (persist) { try { localStorage.setItem(SIDEBAR_KEY, w); } catch (e) {} }
    applyZoom();
    return w;
  }
  try {
    var savedW = parseInt(localStorage.getItem(SIDEBAR_KEY), 10);
    if (savedW) applySidebar(savedW, false);
  } catch (e) {}
  resizer.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    try { resizer.setPointerCapture(e.pointerId); } catch (err) {}
    document.body.classList.add("resizing");
    var move = function (ev) { applySidebar(ev.clientX, false); };
    var up = function (ev) {
      resizer.removeEventListener("pointermove", move);
      resizer.removeEventListener("pointerup", up);
      document.body.classList.remove("resizing");
      applySidebar(ev.clientX, true);
    };
    resizer.addEventListener("pointermove", move);
    resizer.addEventListener("pointerup", up);
  });
  resizer.addEventListener("dblclick", function () {
    try { localStorage.removeItem(SIDEBAR_KEY); } catch (e) {}
    appEl.style.removeProperty("--sidebar-w");
    resizer.removeAttribute("aria-valuenow");
    applyZoom();
  });
  resizer.addEventListener("keydown", function (e) {
    var step = e.shiftKey ? 48 : 16, cur = appEl.querySelector(".sidebar").offsetWidth;
    if (e.key === "ArrowLeft") { e.preventDefault(); applySidebar(cur - step, true); }
    if (e.key === "ArrowRight") { e.preventDefault(); applySidebar(cur + step, true); }
  });
  window.addEventListener("resize", applyZoom);
  $("tabEdit").addEventListener("click", function () { toggleTo("edit"); });
  $("tabPreview").addEventListener("click", function () { toggleTo("preview"); });

  var COVER_FIELDS = ["university", "template", "department", "studentName",
    "studentId", "level", "term", "courseTitle", "courseCode", "assignmentNo",
    "assignmentTitle", "submissionDate", "teacherName", "designation"];
  window.FolioDesk = {
    state: state, download: download, filename: filename,
    coverFields: function () {
      var out = {};
      COVER_FIELDS.forEach(function (id) { out[id] = fields[id].value; });
      return out;
    },
    applyCover: function (data, persist) {
      if (!data) return;
      if (data.university && DATA.universities.some(function (u) {
        return u.id === data.university;
      })) fields.university.value = data.university;
      refreshUniversityOptions();
      COVER_FIELDS.forEach(function (id) {
        if (id === "university") return;
        if (data[id] != null) fields[id].value = String(data[id]).slice(0, 300);
      });
      if (!currentUniversity().departments.some(function (d) {
        return d.slug === fields.department.value;
      })) fields.department.value = "cse";
      render();
      if (persist) { persistEnabled = true; save(); }
    },
    setPersistEnabled: function (on) { persistEnabled = !!on; },
    persistNow: function () { persistEnabled = true; save(); }
  };
  window.FolioDeskUI = {
    applyZoom: applyZoom,
    resetCover: function () { $("resetBtn").click(); }
  };
})();
