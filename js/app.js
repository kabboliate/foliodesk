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
  function buildDeptLinks() {
    var wrap = $("deptLinks");
    DATA.universities[0].departments.forEach(function (d) {
      var a = document.createElement("a");
      a.href = "?dept=" + d.slug + "#editor";
      a.textContent = d.short;
      a.title = d.name + " cover page";
      a.addEventListener("click", function () {
        fields.department.value = d.slug;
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
  }
  function save() {
    var data = {};
    REMEMBERED.forEach(function (id) { data[id] = fields[id].value; });
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
    $("savedNote").hidden = !data.studentName && !data.studentId;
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
  function download() {
    var s = state();
    s.docTitle = s.universityShort + " Assignment Cover Page" +
      (s.courseCode ? " - " + s.courseCode : "");
    return loadCrest().then(function (crest) {
      return window.FolioPdf.buildPdf(s, crest);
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
      $("warning").scrollIntoView({ behavior: "smooth", block: "center" });
      $("downloadAnyway").focus();
      return;
    }
    $("warning").hidden = true;
    download();
  }

  /* Init */
  fillSelect(fields.university, DATA.universities, "id", "name");
  refreshUniversityOptions();
  fields.department.value = "cse";
  buildDeptLinks();
  fields.submissionDate.value = today();
  var hadSaved = restore();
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
  if (hadSaved || fields.studentName.value) $("savedNote").hidden = false;
  render();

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
    $("savedNote").hidden = true;
    render();
    fields.studentName.focus();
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
    if (first) fields[first[0]].focus();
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
    if (window.innerWidth <= 860) {
      $("editor").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
  $("tabEdit").addEventListener("click", function () { toggleTo("edit"); });
  $("tabPreview").addEventListener("click", function () { toggleTo("preview"); });

  window.FolioDesk = { state: state, download: download, filename: filename };
})();
