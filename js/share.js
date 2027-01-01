/* FolioDesk shareable links — no account, no server.
   The whole document (cover fields + assignment HTML + settings) is
   packed into the URL hash:  #s=1d.<base64url(deflate-raw(JSON))>
   Fallback when CompressionStream is unavailable: #s=1p.<base64url(JSON)>.
   Images are never embedded (data URLs would explode the link); they are
   replaced with a placeholder and the sender is warned. Anyone with the
   link can read the document — the dialog says so. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LONG_LINK = 6000;

  /* ---------- base64url ---------- */
  function bytesToB64url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToBytes(str) {
    var b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function streamBytes(stream) {
    return new Response(stream).arrayBuffer().then(function (buf) {
      return new Uint8Array(buf);
    });
  }
  function encodePayload(payload) {
    var json = JSON.stringify(payload);
    var bytes = new TextEncoder().encode(json);
    if (typeof CompressionStream !== "undefined") {
      var cs = new CompressionStream("deflate-raw");
      var writer = cs.writable.getWriter();
      writer.write(bytes); writer.close();
      return streamBytes(cs.readable).then(function (out) {
        return "1d." + bytesToB64url(out);
      }).catch(function () { return "1p." + bytesToB64url(bytes); });
    }
    return Promise.resolve("1p." + bytesToB64url(bytes));
  }
  function decodePayload(code) {
    var dot = code.indexOf(".");
    if (dot < 0) return Promise.reject(new Error("bad format"));
    var kind = code.slice(0, dot), data = code.slice(dot + 1);
    var bytes;
    try { bytes = b64urlToBytes(data); }
    catch (e) { return Promise.reject(new Error("bad encoding")); }
    var done = function (buf) {
      var payload = JSON.parse(new TextDecoder().decode(buf));
      if (!payload || payload.v !== 1 || !payload.cover) {
        throw new Error("unsupported version");
      }
      return payload;
    };
    if (kind === "1p") {
      try { return Promise.resolve(done(bytes)); }
      catch (e) { return Promise.reject(e); }
    }
    if (kind === "1d") {
      if (typeof DecompressionStream === "undefined") {
        return Promise.reject(new Error("browser too old to open this link"));
      }
      var ds = new DecompressionStream("deflate-raw");
      var writer = ds.writable.getWriter();
      writer.write(bytes); writer.close();
      return streamBytes(ds.readable).then(done);
    }
    return Promise.reject(new Error("unsupported version"));
  }

  /* ---------- build payload ---------- */
  function stripImages(html) {
    var doc = new DOMParser().parseFromString(
      "<body>" + String(html || "") + "</body>", "text/html");
    var imgs = doc.body.querySelectorAll("img");
    imgs.forEach(function (img) {
      var p = doc.createElement("p");
      var em = doc.createElement("em");
      em.textContent = "[Image not included in share link]";
      p.appendChild(em);
      var host = img.closest("p,div") || img;
      if (host !== img && host.textContent.trim()) img.remove();
      else host.replaceWith(p);
    });
    return { html: doc.body.innerHTML, images: imgs.length };
  }
  function buildPayload(includeAssignment) {
    var payload = {
      v: 1,
      cover: window.FolioDesk.coverFields(),
      assignment: null,
      settings: null,
      imagesDropped: 0
    };
    if (includeAssignment && window.FolioDeskDoc) {
      var st = window.FolioDeskDoc.getState();
      var stripped = stripImages(
        window.FolioDeskDoc.sanitizeHtml(st.html));
      payload.assignment = stripped.html;
      payload.imagesDropped = stripped.images;
      payload.settings = st.settings;
    }
    return payload;
  }
  function buildLink(includeAssignment) {
    var payload = buildPayload(includeAssignment);
    return encodePayload(payload).then(function (code) {
      var base = location.origin + location.pathname.replace(/[^/]*$/, "app.html");
      return {
        url: base + "#s=" + code,
        imagesDropped: payload.imagesDropped,
        includeAssignment: !!includeAssignment
      };
    });
  }

  /* ---------- share dialog ---------- */
  var dialog = $("shareDialog"), linkInput = $("shareLink"),
      includeBox = $("shareIncludeAssignment"), note = $("shareNote"),
      copyBtn = $("shareCopy"), nativeBtn = $("shareNative");
  function refreshLink() {
    note.textContent = "Creating link…";
    buildLink(includeBox.checked).then(function (res) {
      linkInput.value = res.url;
      var msgs = [];
      if (res.imagesDropped) {
        msgs.push(res.imagesDropped + " image" +
          (res.imagesDropped > 1 ? "s" : "") +
          " not included — links can't carry images. " +
          "Send the PDF if images matter.");
      }
      if (res.url.length > LONG_LINK) {
        msgs.push("This link is very long (" + res.url.length +
          " characters). Some chat apps may break it — " +
          "try cover-only, or send the PDF.");
      }
      msgs.push("Anyone with this link can see the cover details" +
        (res.includeAssignment ? " and assignment" : "") +
        ". No account needed to open it.");
      note.textContent = msgs.join(" ");
      copyBtn.textContent = "Copy link";
    }).catch(function () {
      note.textContent = "Could not create a link in this browser.";
    });
  }
  if (dialog && $("shareBtn")) {
    $("shareBtn").addEventListener("click", function () {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      refreshLink();
    });
    includeBox.addEventListener("change", refreshLink);
    copyBtn.addEventListener("click", function () {
      var done = function () { copyBtn.textContent = "Copied ✓"; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(linkInput.value).then(done, function () {
          linkInput.select(); document.execCommand("copy"); done();
        });
      } else {
        linkInput.select(); document.execCommand("copy"); done();
      }
    });
    if (navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener("click", function () {
        navigator.share({
          title: "FolioDesk assignment",
          text: "Open my BAUST cover page" +
            (includeBox.checked ? " and assignment" : "") + ":",
          url: linkInput.value
        }).catch(function () {});
      });
    }
    $("shareClose").addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) dialog.close();
    });
  }

  /* ---------- open a shared link ---------- */
  var banner = $("sharedBanner");
  function clearHash() {
    try { history.replaceState(null, "", location.pathname + location.search); }
    catch (e) {}
  }
  function openShared() {
    var m = location.hash.match(/^#s=(.+)$/);
    if (!m) return;
    decodePayload(decodeURIComponent(m[1])).then(function (payload) {
      // Snapshot visitor's own saved doc so Dismiss restores it and
      // nothing is overwritten until "Save a copy".
      var ownCover = window.FolioDesk.coverFields();
      var ownDoc = window.FolioDeskDoc
        ? window.FolioDeskDoc.getState() : null;
      window.FolioDesk.setPersistEnabled(false);
      if (window.FolioDeskDoc) window.FolioDeskDoc.setPersistEnabled(false);
      window.FolioDesk.applyCover(payload.cover, false);
      if (payload.assignment != null && window.FolioDeskDoc) {
        window.FolioDeskDoc.applyState(
          { html: payload.assignment, settings: payload.settings }, false);
      }
      if (!banner) return;
      $("sharedBannerText").textContent =
        "Shared document — this is someone else's " +
        (payload.assignment != null ? "cover and assignment" : "cover") +
        ". Your own saved work is untouched.";
      banner.hidden = false;
      $("sharedSave").onclick = function () {
        window.FolioDesk.persistNow();
        if (window.FolioDeskDoc) window.FolioDeskDoc.persistNow();
        banner.hidden = true;
        clearHash();
      };
      $("sharedDismiss").onclick = function () {
        window.FolioDesk.applyCover(ownCover, false);
        if (ownDoc && window.FolioDeskDoc) {
          window.FolioDeskDoc.applyState(ownDoc, false);
        }
        window.FolioDesk.setPersistEnabled(true);
        if (window.FolioDeskDoc) window.FolioDeskDoc.setPersistEnabled(true);
        banner.hidden = true;
        clearHash();
      };
    }).catch(function (err) {
      if (!banner) return;
      $("sharedBannerText").textContent =
        "This share link could not be opened (" + err.message +
        "). Ask the sender for a fresh link or the PDF.";
      $("sharedSave").hidden = true;
      $("sharedDismiss").textContent = "OK";
      $("sharedDismiss").onclick = function () {
        banner.hidden = true; clearHash();
      };
      banner.hidden = false;
    });
  }
  openShared();
  // Pasting a share link while the site is already open only changes
  // the hash (no reload) — handle that too.
  window.addEventListener("hashchange", openShared);

  window.FolioShare = {
    buildLink: buildLink,
    encodePayload: encodePayload,
    decodePayload: decodePayload,
    buildPayload: buildPayload
  };
})();
