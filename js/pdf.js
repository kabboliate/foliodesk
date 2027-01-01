/* FolioDesk vector PDF generator.
   The cover drawing below is a faithful port of renderCoverPageToPdf()
   (baust_classic branch) from Kabbo's original AI Studio app
   src/lib/pdfExporter.ts: same coordinates, font sizes, labels, boxes and
   signature line. Original units are mm with PX_TO_MM = 210/794 mapping
   the 794px preview onto A4; converted to PDF points here.
   No external library, works offline, text stays selectable.
   Works in the browser and in Node (for tests). */
(function (global) {
  "use strict";
  var PAGE_W = 595.28, PAGE_H = 841.89; // A4 in points
  var BLACK = "0 0 0";

  // Approximate Times-Roman character widths (units per 1000 em)
  var W = { " ": 250, i: 278, j: 278, l: 278, f: 278, t: 278, r: 333, I: 333,
    m: 778, w: 722, M: 889, W: 944, ".": 250, ",": 250, ":": 278, ";": 278,
    "-": 333, "(": 333, ")": 333, "/": 278, "&": 778, "'": 180, "1": 500 };
  function textWidth(s, size, bold) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (W[c]) w += W[c];
      else if (c >= "0" && c <= "9") w += 500;
      else if (c >= "A" && c <= "Z") w += 667;
      else w += 500;
    }
    return (w / 1000) * size * (bold ? 1.04 : 1);
  }
  function wrap(s, size, bold, maxW) {
    var words = String(s || "").split(/\s+/).filter(Boolean), lines = [], line = "";
    words.forEach(function (word) {
      var t = line ? line + " " + word : word;
      if (textWidth(t, size, bold) > maxW && line) { lines.push(line); line = word; }
      else line = t;
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
      .replace(/•/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
      .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  function contentStream(s, crest) {
    var ops = [];
    var PX = 210 / 794;              // original PX_TO_MM
    var MM = 72 / 25.4;              // mm -> PDF points
    function X(mm) { return mm * MM; }
    function Y(mmFromTop) { return PAGE_H - mmFromTop * MM; }
    // font: F1 Times-Roman, F2 Times-Bold, F3 Times-Italic, F4 Helvetica
    function text(str, xMm, yMm, sizePt, font, align) {
      var wPt = textWidth(str, sizePt, font === "F2");
      var tx = align === "center" ? X(xMm) - wPt / 2 : X(xMm);
      ops.push("0 0 0 rg BT /" + font + " " + sizePt + " Tf " +
        tx.toFixed(2) + " " + Y(yMm).toFixed(2) + " Td (" + esc(str) + ") Tj ET");
    }
    function rect(xMm, yMm, wMm, hMm, lwMm) {
      ops.push(BLACK + " RG " + (lwMm * MM).toFixed(3) + " w " + X(xMm).toFixed(2) + " " +
        Y(yMm + hMm).toFixed(2) + " " + X(wMm).toFixed(2) + " " + X(hMm).toFixed(2) + " re S");
    }
    function wrapMm(str, sizePt, font, maxWMm) {
      return wrap(str, sizePt, font === "F2", maxWMm * MM);
    }

    var marginX = 70 * PX;           // 18.51mm
    var lines = s.universityLines || [
      "Bangladesh Army University of Science",
      "and Technology (BAUST), Saidpur"
    ];

    // 1. University heading: Times Bold 17pt, centered, 34px line step
    var yCursor = 88 * PX + 5.8;
    lines.forEach(function (line) {
      text(line, 105, yCursor, 17, "F2", "center");
      yCursor += 34 * PX;
    });

    // 2. Emblem: 156x156px centered, top at 174px
    if (crest) {
      var logoW = 156 * PX, logoH = 156 * PX, logoTop = 174 * PX;
      ops.push("q " + X(logoW).toFixed(2) + " 0 0 " + X(logoH).toFixed(2) + " " +
        X((210 - logoW) / 2).toFixed(2) + " " + Y(logoTop + logoH).toFixed(2) + " cm /Im1 Do Q");
    }

    // 3. Heading: Times Bold 20pt, centered
    text(s.headingText || "Assignment", 105, 368 * PX + 6.8, 20, "F2", "center");

    // 4. Assignment information table
    var info = [
      ["Department", s.departmentName],
      ["Course Title", s.courseTitle],
      ["Course Code", s.courseCode],
      ["Assignment No", s.assignmentNo],
      ["Assignment Name", s.assignmentTitle]
    ];
    var labelX = marginX + 6 * PX;
    var colonX = marginX + 198 * PX;
    var valueX = marginX + 224 * PX;
    var valueMaxW = 210 - marginX - valueX;
    var rowY = 446 * PX;
    var baseRowStep = 34 * PX;
    var lineStep = 19 * PX;
    info.forEach(function (row) {
      text(row[0], labelX, rowY, 12, "F3");
      text(":", colonX, rowY, 12, "F3");
      var val = String(row[1] == null ? "" : row[1]).trim();
      var wrapped = val ? wrapMm(val, 11, "F4", valueMaxW) : [""];
      wrapped.forEach(function (ln, li) {
        if (ln) text(ln, valueX, rowY + li * lineStep, 11, "F4");
      });
      rowY += baseRowStep + Math.max(0, wrapped.length - 1) * lineStep;
    });

    // 5. Submitted By / Submitted To boxes
    var boxesHeadingY = Math.max(706 * PX, rowY + 18 * PX);
    var boxTopY = boxesHeadingY + 3.2;
    var gap = 32 * PX;
    var boxW = (210 - marginX * 2 - gap) / 2;
    var leftBoxX = marginX;
    var rightBoxX = marginX + boxW + gap;
    var leftRows = 4, rightRows = 3;
    var boxH = Math.max(164 * PX, leftRows * 10.2 + 8);

    text(s.submittedByHeading || "Submitted By", leftBoxX + 6 * PX, boxesHeadingY, 12, "F3");
    text(s.submittedToHeading || "Submitted To", rightBoxX + 6 * PX, boxesHeadingY, 12, "F3");
    rect(leftBoxX, boxTopY, boxW, boxH, 2 * PX);
    rect(rightBoxX, boxTopY, boxW, boxH, 2 * PX);

    var innerPadX = 11 * PX;
    var innerTopOffset = 7.2;
    var usableH = boxH - innerTopOffset - 5.2;
    function boxRow(x, y, str) {
      // Original: doc.text(str, x, y, {maxWidth: boxW - innerPadX*2})
      wrapMm(str, 11, "F3", boxW - innerPadX * 2).forEach(function (ln, li) {
        if (ln) text(ln, x, y + li * lineStep, 11, "F3");
      });
    }
    var leftStep = usableH / (leftRows - 1);
    var leftData = [
      "Name: " + (s.studentName || ""),
      "Id: " + (s.studentId || ""),
      null, // Level / Term inline row
      "Date of submission: " + (s.dateLabel || "")
    ];
    leftData.forEach(function (str, idx) {
      var y = boxTopY + innerTopOffset + idx * leftStep;
      if (str === null) {
        text("Level: " + (s.level || ""), leftBoxX + innerPadX, y, 11, "F3");
        text("Term: " + (s.term || ""), leftBoxX + innerPadX + 126 * PX, y, 11, "F3");
      } else {
        boxRow(leftBoxX + innerPadX, y, str);
      }
    });
    var rightStep = usableH / (rightRows - 1);
    [
      "Name of the Teacher: " + (s.teacherName || ""),
      "Designation: " + (s.designation || ""),
      "Signature: " + (s.signature ||
        "......................................................")
    ].forEach(function (str, idx) {
      boxRow(rightBoxX + innerPadX, boxTopY + innerTopOffset + idx * rightStep, str);
    });

    return ops.join("\n");
  }

  function deflate(bytes) {
    if (typeof module !== "undefined" && module.exports) {
      try { return Promise.resolve(new Uint8Array(require("zlib").deflateSync(Buffer.from(bytes)))); }
      catch (e) { return Promise.resolve(null); }
    }
    if (typeof CompressionStream !== "undefined") {
      var cs = new CompressionStream("deflate");
      var writer = cs.writable.getWriter(); writer.write(bytes); writer.close();
      return new Response(cs.readable).arrayBuffer()
        .then(function (b) { return new Uint8Array(b); })
        .catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function latin1(str) {
    var b = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 0xff;
    return b;
  }
  function streamObj(dict, bytes) {
    return deflate(bytes).then(function (comp) {
      var data = comp || bytes;
      var head = latin1(dict + (comp ? " /Filter /FlateDecode" : "") +
        " /Length " + data.length + " >>\nstream\n");
      var tail = latin1("\nendstream");
      var out = new Uint8Array(head.length + data.length + tail.length);
      out.set(head); out.set(data, head.length); out.set(tail, head.length + data.length);
      return out;
    });
  }

  /* state: plain object of cover fields. crest: {width,height,rgba} or null.
     Returns Promise<Uint8Array> of PDF bytes. */
  function buildPdf(state, crest) {
    var objects = []; // 1-based; filled below
    var content = latin1(contentStream(state, crest));
    var jobs = [];
    jobs.push(streamObj("<<", content).then(function (b) { objects[4] = b; }));
    if (crest) {
      var n = crest.width * crest.height, rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
      for (var i = 0; i < n; i++) {
        rgb[i * 3] = crest.rgba[i * 4]; rgb[i * 3 + 1] = crest.rgba[i * 4 + 1];
        rgb[i * 3 + 2] = crest.rgba[i * 4 + 2]; alpha[i] = crest.rgba[i * 4 + 3];
      }
      jobs.push(streamObj("<< /Type /XObject /Subtype /Image /Width " + crest.width +
        " /Height " + crest.height + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask 7 0 R",
        rgb).then(function (b) { objects[6] = b; }));
      jobs.push(streamObj("<< /Type /XObject /Subtype /Image /Width " + crest.width +
        " /Height " + crest.height + " /ColorSpace /DeviceGray /BitsPerComponent 8",
        alpha).then(function (b) { objects[7] = b; }));
    }
    return Promise.all(jobs).then(function () {
      objects[1] = latin1("<< /Type /Catalog /Pages 2 0 R >>");
      objects[2] = latin1("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
      objects[3] = latin1("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PAGE_W + " " + PAGE_H +
        "] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 8 0 R /F3 10 0 R /F4 11 0 R >>" +
        (crest ? " /XObject << /Im1 6 0 R >>" : "") + " >> >>");
      objects[5] = latin1("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>");
      objects[8] = latin1("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>");
      objects[9] = latin1("<< /Title (" + esc(state.docTitle || "Assignment Cover Page") +
        ") /Creator (FolioDesk) >>");
      objects[10] = latin1("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>");
      objects[11] = latin1("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
      var count = 11, chunks = [], offsets = [0], pos = 0;
      function push(b) { chunks.push(b); pos += b.length; }
      push(latin1("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"));
      for (var i = 1; i <= count; i++) {
        offsets[i] = pos;
        push(latin1(i + " 0 obj\n"));
        push(objects[i] || latin1("<< >>"));
        push(latin1("\nendobj\n"));
      }
      var xrefPos = pos;
      var xref = "xref\n0 " + (count + 1) + "\n0000000000 65535 f \n";
      for (var j = 1; j <= count; j++) {
        xref += ("0000000000" + offsets[j]).slice(-10) + " 00000 n \n";
      }
      xref += "trailer\n<< /Size " + (count + 1) + " /Root 1 0 R /Info 9 0 R >>\n" +
        "startxref\n" + xrefPos + "\n%%EOF";
      push(latin1(xref));
      var total = chunks.reduce(function (a, c) { return a + c.length; }, 0);
      var out = new Uint8Array(total), o = 0;
      chunks.forEach(function (c) { out.set(c, o); o += c.length; });
      return out;
    });
  }

  var api = { buildPdf: buildPdf, _contentStream: contentStream };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.FolioPdf = api;
})(typeof window !== "undefined" ? window : globalThis);
