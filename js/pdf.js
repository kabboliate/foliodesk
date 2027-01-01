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


  /* ---- Assignment pages (v3): flow layout in mm, like original
     exportDocumentToPdf. Fonts: Times/Helvetica/Courier core families. */
  var FONT_MAP = {
    "Times New Roman": { n: "Times-Roman", b: "Times-Bold", i: "Times-Italic", bi: "Times-BoldItalic", f: 1 },
    "Georgia": { n: "Times-Roman", b: "Times-Bold", i: "Times-Italic", bi: "Times-BoldItalic", f: 1.02 },
    "Arial": { n: "Helvetica", b: "Helvetica-Bold", i: "Helvetica-Oblique", bi: "Helvetica-BoldOblique", f: 1.08 },
    "Courier New": { n: "Courier", b: "Courier-Bold", i: "Courier-Oblique", bi: "Courier-BoldOblique", f: 1.2 }
  };
  function assignmentStreams(doc, fontIds, imageIds) {
    var s = doc.settings;
    var MM = 72 / 25.4, PT = 25.4 / 72;
    var mL = s.marginLeftMm, mR = s.marginRightMm, mT = s.marginTopMm, mB = s.marginBottomMm;
    var contentW = 210 - mL - mR;
    var maxY = 297 - mB - (s.showPageNumbers ? 8 : 2);
    var pages = [[]], cursorY = mT, imgSeq = 0;
    function ops() { return pages[pages.length - 1]; }
    function newPage() { pages.push([]); cursorY = mT; }
    function X(mm) { return (mm * MM).toFixed(2); }
    function Y(mm) { return (PAGE_H - mm * MM).toFixed(2); }
    function fontFor(run, baseSize, forceBold) {
      var fam = FONT_MAP[run.fontFamily || s.defaultFontFamily] || FONT_MAP["Times New Roman"];
      var bold = run.bold || forceBold, ital = run.italic;
      var name = bold && ital ? fam.bi : bold ? fam.b : ital ? fam.i : fam.n;
      if (!fontIds[name]) fontIds[name] = "F" + (Object.keys(fontIds).length + 20);
      return { id: fontIds[name], size: run.fontSizePt || baseSize, factor: fam.f, bold: bold };
    }
    var DOC_W = { a:444,b:500,c:444,d:500,e:444,f:333,g:500,h:500,i:278,
      j:278,k:500,l:278,m:778,n:500,o:500,p:500,q:500,r:333,s:389,t:278,
      u:500,v:500,w:722,x:500,y:500,z:444,A:722,B:667,C:722,D:722,E:611,
      F:556,G:722,H:722,I:333,J:389,K:722,L:611,M:889,N:722,O:722,P:556,
      Q:722,R:667,S:556,T:611,U:722,V:722,W:944,X:722,Y:722,Z:611,
      " ":250,".":250,",":250,":":278,";":278,"-":333,"(":333,")":333,
      "/":278,"&":778,"'":180,"\"":333,"?":444,"!":333,"+":564,"=":564,
      "%":889,"@":1015,"#":556,"*":389,"_":500,"[":333,"]":333 };
    function docTextWidth(text, size, bold) {
      var w = 0;
      for (var i = 0; i < text.length; i++) {
        var c = text[i];
        if (DOC_W[c]) w += DOC_W[c];
        else if (c >= "0" && c <= "9") w += 500;
        else w += 500;
      }
      return (w / 1000) * size * (bold ? 1.13 : 1);
    }
    function runWidth(text, run, baseSize, forceBold) {
      var f = fontFor(run, baseSize, forceBold);
      return docTextWidth(text, f.size, f.bold) * f.factor / MM; // mm
    }
    function colorOp(c, stroke) {
      if (!c) return stroke ? "0 0 0 RG" : "0 0 0 rg";
      return c.map(function (v) { return v.toFixed(3); }).join(" ") + (stroke ? " RG" : " rg");
    }
    /* wrap runs into lines of {segs:[{text,run,w}], width, maxSize} */
    function wrapRuns(runs, baseSize, forceBold, availW) {
      var words = [];
      runs.forEach(function (run) {
        String(run.text || "").split(/(\s+)/).forEach(function (tok) {
          if (!tok) return;
          if (tok.indexOf("\n") >= 0) {
            tok.split("\n").forEach(function (part, i) {
              if (i > 0) words.push({ br: true });
              if (part) words.push({ text: part, run: run });
            });
          } else if (/^\s+$/.test(tok)) words.push({ space: true, run: run });
          else words.push({ text: tok, run: run });
        });
      });
      var lines = [], line = [], lineW = 0;
      function pushLine() {
        while (line.length && line[line.length - 1].space) line.pop();
        var w = line.reduce(function (a, seg) { return a + seg.w; }, 0);
        var ms = line.reduce(function (a, seg) {
          return Math.max(a, seg.run.fontSizePt || baseSize);
        }, baseSize);
        lines.push({ segs: line, width: w, maxSize: ms });
        line = []; lineW = 0;
      }
      words.forEach(function (word) {
        if (word.br) { pushLine(); return; }
        var text = word.space ? " " : word.text;
        var w = runWidth(text, word.run, baseSize, forceBold);
        if (!word.space && lineW + w > availW && line.some(function (x) { return !x.space; })) {
          pushLine();
        }
        if (word.space && !line.length) return;
        line.push({ text: text, run: word.run, w: w, space: !!word.space });
        lineW += w;
      });
      if (line.length || !lines.length) pushLine();
      return lines;
    }
    function drawLine(line, xMm, baselineMm, availW, align, baseSize, forceBold, justify) {
      var extra = 0, gaps = 0;
      var startX = xMm;
      if (align === "center") startX = xMm + (availW - line.width) / 2;
      else if (align === "right") startX = xMm + availW - line.width;
      else if (align === "justify" && justify) {
        gaps = line.segs.filter(function (seg) { return seg.space; }).length;
        if (gaps) extra = (availW - line.width) / gaps;
      }
      var x = startX;
      line.segs.forEach(function (seg) {
        if (!seg.space && seg.text.trim()) {
          var f = fontFor(seg.run, baseSize, forceBold);
          if (seg.run.highlight) {
            ops().push(colorOp(seg.run.highlight) + " " + X(x) + " " +
              Y(baselineMm + f.size * PT * 0.22) + " " + X(seg.w) + " " +
              (f.size * 1.15).toFixed(2) + " re f");
          }
          ops().push(colorOp(seg.run.color) + " BT /" + f.id + " " + f.size +
            " Tf " + X(x) + " " + Y(baselineMm) + " Td (" + esc(seg.text) + ") Tj ET");
          var decoY = null;
          if (seg.run.underline) decoY = baselineMm + f.size * PT * 0.14;
          if (seg.run.strike) decoY = baselineMm - f.size * PT * 0.32;
          if (seg.run.overline) decoY = baselineMm - f.size * PT * 0.95;
          if (decoY !== null) {
            ops().push(colorOp(seg.run.color, true) + " 0.6 w " + X(x) + " " +
              Y(decoY) + " m " + X(x + seg.w) + " " + Y(decoY) + " l S");
          }
        }
        x += seg.w + (seg.space ? extra : 0);
      });
    }
    function renderTextBlock(block, opts) {
      var baseSize = opts.baseSize;
      var indent = (block.indentMm || 0) + (opts.extraIndentMm || 0);
      var xLeft = mL + indent, availW = Math.max(20, contentW - indent);
      var lh = block.lineHeight || s.defaultLineHeight;
      var spaceAfter = block.spaceAfterPt != null
        ? block.spaceAfterPt : opts.defaultSpaceAfterPt;
      if (opts.marginTopMm && cursorY > mT + 1) cursorY += opts.marginTopMm;
      var runs = block.runs && block.runs.length ? block.runs : [{ text: "" }];
      var lines = wrapRuns(runs, baseSize, opts.forceBold, availW);
      lines.forEach(function (line, li) {
        var lineH = line.maxSize * PT * lh;
        if (cursorY + lineH > maxY && cursorY > mT + 1) newPage();
        var baseline = cursorY + line.maxSize * PT * 0.85 +
          (lineH - line.maxSize * PT) / 2;
        drawLine(line, xLeft, baseline, availW, block.align || "left",
          baseSize, opts.forceBold, li < lines.length - 1);
        cursorY += lineH;
      });
      cursorY += spaceAfter * PT;
    }
    function ensureSpace(mm) {
      if (cursorY + mm > maxY && cursorY > mT + 1) newPage();
    }
    (doc.blocks || []).forEach(function (block) {
      if (block.type === "break") { newPage(); return; }
      if (block.type === "h1" || block.type === "h2" || block.type === "h3") {
        var lvl = block.type === "h1" ? 1 : block.type === "h2" ? 2 : 3;
        renderTextBlock(block, {
          baseSize: lvl === 1 ? 18 : lvl === 2 ? 15 : 13, forceBold: true,
          marginTopMm: lvl === 1 ? 4 : 3, defaultSpaceAfterPt: 6
        });
        return;
      }
      if (block.type === "li") {
        var prefix = block.ordered ? block.index + ". " : "• ";
        var b = Object.assign({}, block, {
          runs: [{ text: prefix }].concat(block.runs || [])
        });
        renderTextBlock(b, {
          baseSize: s.defaultFontSizePt, defaultSpaceAfterPt: 2,
          extraIndentMm: 6
        });
        return;
      }
      if (block.type === "hr") {
        ensureSpace(6); cursorY += 2.5;
        ops().push("0.216 0.255 0.318 RG 0.85 w " + X(mL) + " " + Y(cursorY) +
          " m " + X(210 - mR) + " " + Y(cursorY) + " l S");
        cursorY += 4; return;
      }
      if (block.type === "image") {
        if (!block.rgba) return;
        var imgW = contentW * Math.min(100, Math.max(15, block.widthPct || 70)) / 100;
        var ratio = block.rgba.height / Math.max(1, block.rgba.width);
        var imgH = imgW * ratio, maxImgH = maxY - mT - 8;
        if (imgH > maxImgH) { imgH = maxImgH; imgW = imgH / Math.max(0.01, ratio); }
        ensureSpace(imgH + 6);
        var imgX = mL + (contentW - imgW) / 2;
        if (block.align === "left") imgX = mL;
        if (block.align === "right") imgX = 210 - mR - imgW;
        var imgName = "Im" + (++imgSeq + 1);
        imageIds.push({ name: imgName, rgba: block.rgba });
        ops().push("q " + X(imgW) + " 0 0 " + X(imgH) + " " + X(imgX) + " " +
          Y(cursorY + 1 + imgH) + " cm /" + imgName + " Do Q");
        cursorY += imgH + 5; return;
      }
      if (block.type === "table") {
        var rows = block.rows || [];
        if (!rows.length) return;
        var cols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
        var colW = contentW / cols, cellPad = 2;
        cursorY += 2;
        rows.forEach(function (row) {
          var cellLines = row.map(function (cell) {
            return wrapRuns(cell.runs && cell.runs.length ? cell.runs : [{ text: "" }],
              s.defaultFontSizePt, cell.header, colW - cellPad * 2);
          });
          var rowH = Math.max.apply(null, cellLines.map(function (ls) {
            return ls.reduce(function (a, l) {
              return a + l.maxSize * PT * s.defaultLineHeight;
            }, 0);
          })) + cellPad * 2;
          ensureSpace(rowH);
          var yTop = cursorY;
          row.forEach(function (cell, ci) {
            var cx = mL + ci * colW;
            ops().push("0.42 0.45 0.5 RG 0.6 w " + X(cx) + " " + Y(yTop + rowH) +
              " " + X(colW) + " " + X(rowH) + " re S");
            var cy = yTop + cellPad;
            cellLines[ci].forEach(function (line) {
              var lineH = line.maxSize * PT * s.defaultLineHeight;
              drawLine(line, cx + cellPad,
                cy + line.maxSize * PT * 0.85 + (lineH - line.maxSize * PT) / 2,
                colW - cellPad * 2, "left", s.defaultFontSizePt, cell.header, false);
              cy += lineH;
            });
          });
          cursorY += rowH;
        });
        cursorY += 4; return;
      }
      renderTextBlock(block, {
        baseSize: s.defaultFontSizePt,
        defaultSpaceAfterPt: s.defaultParagraphSpacingPt
      });
    });
    return pages.map(function (p) { return p.join("\n"); });
  }
  function pageNumberOp(doc, physical, total, hasCover, fontIds) {
    var s = doc.settings;
    if (!s.showPageNumbers) return "";
    if (physical === 1 && hasCover && s.skipCoverPageNumber) return "";
    var display = hasCover && s.skipCoverPageNumber ? physical - 1 : physical;
    var fam = FONT_MAP[s.defaultFontFamily] || FONT_MAP["Times New Roman"];
    if (!fontIds[fam.n]) fontIds[fam.n] = "F" + (Object.keys(fontIds).length + 20);
    var MM = 72 / 25.4;
    var xMm = s.pageNumberPosition === "bottom-right"
      ? 210 - s.marginRightMm : 105;
    var w = textWidth(String(display), 10, false) / MM;
    if (s.pageNumberPosition === "bottom-right") xMm -= w;
    else xMm -= w / 2;
    var yMm = 297 - Math.max(10, s.marginBottomMm * 0.45);
    return "0.294 0.333 0.388 rg BT /" + fontIds[fam.n] + " 10 Tf " +
      (xMm * MM).toFixed(2) + " " + (PAGE_H - yMm * MM).toFixed(2) +
      " Td (" + display + ") Tj ET";
  }

  /* state: cover fields. crest: {width,height,rgba} or null.
     doc (optional): {blocks, hasBody, settings} from editor.js.
     Page 1 cover stream is the unchanged original port.
     Returns Promise<Uint8Array> of PDF bytes. */
  function buildPdf(state, crest, doc) {
    var settings = doc && doc.settings ? doc.settings : {
      includeCoverPage: true, showPageNumbers: false,
      skipCoverPageNumber: true, pageNumberPosition: "bottom-center",
      marginLeftMm: 25.4, marginRightMm: 25.4, marginTopMm: 25.4,
      marginBottomMm: 25.4, defaultFontFamily: "Times New Roman",
      defaultFontSizePt: 12, defaultLineHeight: 1.5,
      defaultParagraphSpacingPt: 8
    };
    var hasCover = settings.includeCoverPage !== false;
    var fontIds = { "Times-Roman": "F1", "Times-Bold": "F2",
                    "Times-Italic": "F3", "Helvetica": "F4" };
    var imageIds = [];
    var streams = [];
    if (hasCover) streams.push(contentStream(state, crest));
    var bodyStreams = [];
    if (doc && (doc.hasBody || !hasCover)) {
      bodyStreams = assignmentStreams(
        { blocks: doc.blocks || [], settings: settings }, fontIds, imageIds);
    }
    streams = streams.concat(bodyStreams);
    if (!streams.length) streams = [""];
    // page numbers appended per physical page
    streams = streams.map(function (stream, i) {
      var pn = pageNumberOp({ settings: settings }, i + 1, streams.length,
        hasCover, fontIds);
      return pn ? stream + "\n" + pn : stream;
    });

    var objects = [], jobs = [], nextId = 1;
    function alloc() { return nextId++; }
    var catalogId = alloc(), pagesId = alloc(), infoId = alloc();
    var fontObjIds = {};
    Object.keys(fontIds).forEach(function (name) { fontObjIds[name] = alloc(); });
    var crestId = crest && hasCover ? alloc() : null;
    var crestMaskId = crest && hasCover ? alloc() : null;
    imageIds.forEach(function (img) {
      img.objId = alloc(); img.maskId = alloc();
    });
    var pageIds = streams.map(function () {
      return { page: alloc(), content: alloc() };
    });

    function imageJobs(rgba, objId, maskId) {
      var n = rgba.width * rgba.height;
      var rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
      for (var i = 0; i < n; i++) {
        rgb[i * 3] = rgba.rgba[i * 4]; rgb[i * 3 + 1] = rgba.rgba[i * 4 + 1];
        rgb[i * 3 + 2] = rgba.rgba[i * 4 + 2]; alpha[i] = rgba.rgba[i * 4 + 3];
      }
      jobs.push(streamObj("<< /Type /XObject /Subtype /Image /Width " + rgba.width +
        " /Height " + rgba.height + " /ColorSpace /DeviceRGB /BitsPerComponent 8" +
        " /SMask " + maskId + " 0 R", rgb)
        .then(function (b) { objects[objId] = b; }));
      jobs.push(streamObj("<< /Type /XObject /Subtype /Image /Width " + rgba.width +
        " /Height " + rgba.height + " /ColorSpace /DeviceGray /BitsPerComponent 8",
        alpha).then(function (b) { objects[maskId] = b; }));
    }
    streams.forEach(function (stream, i) {
      jobs.push(streamObj("<<", latin1(stream)).then(function (b) {
        objects[pageIds[i].content] = b;
      }));
    });
    if (crestId) imageJobs(crest, crestId, crestMaskId);
    imageIds.forEach(function (img) { imageJobs(img.rgba, img.objId, img.maskId); });

    return Promise.all(jobs).then(function () {
      var fontRes = Object.keys(fontIds).map(function (name) {
        return "/" + fontIds[name] + " " + fontObjIds[name] + " 0 R";
      }).join(" ");
      var xobjects = [];
      if (crestId) xobjects.push("/Im1 " + crestId + " 0 R");
      imageIds.forEach(function (img) {
        xobjects.push("/" + img.name + " " + img.objId + " 0 R");
      });
      objects[catalogId] = latin1("<< /Type /Catalog /Pages " + pagesId + " 0 R >>");
      objects[pagesId] = latin1("<< /Type /Pages /Kids [" +
        pageIds.map(function (p) { return p.page + " 0 R"; }).join(" ") +
        "] /Count " + pageIds.length + " >>");
      objects[infoId] = latin1("<< /Title (" +
        esc(state.docTitle || "Assignment Cover Page") +
        ") /Creator (FolioDesk) >>");
      Object.keys(fontIds).forEach(function (name) {
        objects[fontObjIds[name]] = latin1(
          "<< /Type /Font /Subtype /Type1 /BaseFont /" + name +
          " /Encoding /WinAnsiEncoding >>");
      });
      pageIds.forEach(function (p) {
        objects[p.page] = latin1("<< /Type /Page /Parent " + pagesId +
          " 0 R /MediaBox [0 0 " + PAGE_W + " " + PAGE_H + "] /Contents " +
          p.content + " 0 R /Resources << /Font << " + fontRes + " >>" +
          (xobjects.length
            ? " /XObject << " + xobjects.join(" ") + " >>" : "") +
          " >> >>");
      });
      var count = nextId - 1, chunks = [], offsets = [0], pos = 0;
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
      xref += "trailer\n<< /Size " + (count + 1) + " /Root " + catalogId +
        " 0 R /Info " + infoId + " 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF";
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
