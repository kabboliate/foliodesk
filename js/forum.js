/* FolioDesk student forum.
   Public read; Google sign-in to post/comment/like/report.
   All rendering via textContent (XSS-safe; bodies are plain text).
   Backend: Firebase Auth + Firestore, rules in firestore.rules.
   A mock in-memory adapter exists for local QA only — it activates
   solely when a test harness sets window.__FOLIO_FORUM_MOCK__ before
   this script loads; normal visitors never see seeded data. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var ADMIN_EMAIL = window.FOLIODESK_FORUM_ADMIN_EMAIL || "";
  var PAGE_SIZE = 20;
  var POST_COOLDOWN_MS = 30000, COMMENT_COOLDOWN_MS = 10000;

  var CATEGORIES = [{ slug: "general", label: "General" }].concat(
    window.FOLIODESK_DATA.universities[0].departments.map(function (d) {
      return { slug: d.slug, label: d.short, title: d.name };
    }));
  var catLabel = {};
  CATEGORIES.forEach(function (c) { catLabel[c.slug] = c.label; });

  var state = {
    user: null, category: "all", sort: "new", search: "",
    posts: [], cursor: null, hasMore: false, loading: false,
    thread: null, comments: [], liked: {},
    lastPostAt: 0, lastCommentAt: 0, ready: false
  };
  function isAdmin() {
    return !!(state.user && state.user.email === ADMIN_EMAIL);
  }
  function banner(msg) {
    var b = $("forumBanner");
    b.textContent = msg || "";
    b.hidden = !msg;
  }
  function ago(ms) {
    if (!ms) return "";
    var s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return "just now";
    var m = Math.floor(s / 60); if (m < 60) return m + "m ago";
    var h = Math.floor(m / 60); if (h < 24) return h + "h ago";
    var d = Math.floor(h / 24); if (d < 30) return d + "d ago";
    return new Date(ms).toLocaleDateString();
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function avatar(author) {
    if (author.authorPhoto) {
      var img = document.createElement("img");
      img.className = "avatar"; img.alt = ""; img.width = 32; img.height = 32;
      img.src = author.authorPhoto; img.referrerPolicy = "no-referrer";
      return img;
    }
    var a = el("span", "avatar avatar-fallback",
      (author.authorName || "?").trim().charAt(0).toUpperCase() || "?");
    return a;
  }
  function metaLine(item) {
    var meta = el("div", "post-meta");
    meta.appendChild(avatar(item));
    meta.appendChild(el("span", "post-author", item.authorName || "Student"));
    meta.appendChild(el("span", "post-dot", "·"));
    meta.appendChild(el("span", null, ago(item.createdAt)));
    var chip = el("span", "cat-chip", catLabel[item.category] || item.category);
    meta.appendChild(chip);
    return meta;
  }

  /* ================= adapters ================= */
  function firebaseAdapter() {
    var cfg = window.FOLIODESK_FIREBASE_CONFIG || {};
    if (!cfg.apiKey || /PLACEHOLDER/.test(cfg.apiKey) ||
        typeof firebase === "undefined") return null;
    firebase.initializeApp(cfg);
    var auth = firebase.auth(), db = firebase.firestore();
    var FV = firebase.firestore.FieldValue;
    function norm(doc) {
      var d = doc.data() || {};
      return {
        id: doc.id, title: d.title || "", body: d.body || "",
        category: d.category || "general",
        authorId: d.authorId, authorName: d.authorName,
        authorPhoto: d.authorPhoto || "",
        createdAt: d.createdAt && d.createdAt.toMillis
          ? d.createdAt.toMillis() : 0,
        updatedAt: d.updatedAt && d.updatedAt.toMillis
          ? d.updatedAt.toMillis() : 0,
        commentCount: d.commentCount || 0, likeCount: d.likeCount || 0
      };
    }
    function normComment(doc) {
      var d = doc.data() || {};
      return {
        id: doc.id, body: d.body || "", authorId: d.authorId,
        authorName: d.authorName, authorPhoto: d.authorPhoto || "",
        createdAt: d.createdAt && d.createdAt.toMillis
          ? d.createdAt.toMillis() : 0
      };
    }
    return {
      init: function (onUser) {
        auth.onAuthStateChanged(function (u) {
          onUser(u ? {
            uid: u.uid, name: u.displayName || "Student",
            email: u.email || "", photo: u.photoURL || ""
          } : null);
        });
      },
      signIn: function () {
        return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      },
      signOut: function () { return auth.signOut(); },
      listPosts: function (opts) {
        var q = db.collection("posts");
        if (opts.category !== "all") {
          q = q.where("category", "==", opts.category);
        }
        q = q.orderBy(opts.sort === "active" ? "updatedAt" : "createdAt", "desc");
        if (opts.cursor) q = q.startAfter(opts.cursor);
        return q.limit(PAGE_SIZE + 1).get().then(function (snap) {
          var docs = snap.docs;
          var hasMore = docs.length > PAGE_SIZE;
          docs = docs.slice(0, PAGE_SIZE);
          return {
            posts: docs.map(norm),
            cursor: docs.length ? docs[docs.length - 1] : null,
            hasMore: hasMore
          };
        });
      },
      getPost: function (id) {
        return db.collection("posts").doc(id).get().then(function (doc) {
          return doc.exists ? norm(doc) : null;
        });
      },
      listComments: function (postId) {
        return db.collection("posts").doc(postId).collection("comments")
          .orderBy("createdAt", "asc").limit(200).get()
          .then(function (snap) { return snap.docs.map(normComment); });
      },
      createPost: function (user, data) {
        return db.collection("posts").add({
          title: data.title, body: data.body, category: data.category,
          authorId: user.uid, authorName: user.name,
          authorPhoto: user.photo || "",
          createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp(),
          commentCount: 0, likeCount: 0
        }).then(function (ref) { return ref.id; });
      },
      createComment: function (user, postId, body) {
        var batch = db.batch();
        var cref = db.collection("posts").doc(postId)
          .collection("comments").doc();
        batch.set(cref, {
          body: body, authorId: user.uid, authorName: user.name,
          authorPhoto: user.photo || "", createdAt: FV.serverTimestamp()
        });
        batch.update(db.collection("posts").doc(postId), {
          commentCount: FV.increment(1), updatedAt: FV.serverTimestamp()
        });
        return batch.commit().then(function () { return cref.id; });
      },
      deletePost: function (postId) {
        // Best effort: clear comments/likes first (admin/own per rules).
        var ref = db.collection("posts").doc(postId);
        var clear = function (sub) {
          return ref.collection(sub).limit(200).get().then(function (snap) {
            var batch = db.batch();
            snap.docs.forEach(function (d) { batch.delete(d.ref); });
            return snap.empty ? null : batch.commit();
          }).catch(function () { return null; });
        };
        return clear("comments").then(function () {
          return clear("likes");
        }).then(function () { return ref.delete(); });
      },
      deleteComment: function (postId, commentId) {
        var batch = db.batch();
        batch.delete(db.collection("posts").doc(postId)
          .collection("comments").doc(commentId));
        batch.update(db.collection("posts").doc(postId), {
          commentCount: FV.increment(-1)
        });
        return batch.commit();
      },
      toggleLike: function (user, post) {
        var lref = db.collection("posts").doc(post.id)
          .collection("likes").doc(user.uid);
        return lref.get().then(function (doc) {
          var batch = db.batch();
          if (doc.exists) {
            batch.delete(lref);
            batch.update(db.collection("posts").doc(post.id),
              { likeCount: FV.increment(-1) });
            return batch.commit().then(function () {
              return { liked: false, likeCount: Math.max(0, post.likeCount - 1) };
            });
          }
          batch.set(lref, { createdAt: FV.serverTimestamp() });
          batch.update(db.collection("posts").doc(post.id),
            { likeCount: FV.increment(1) });
          return batch.commit().then(function () {
            return { liked: true, likeCount: post.likeCount + 1 };
          });
        });
      },
      likedSet: function (user, postIds) {
        if (!user || !postIds.length) return Promise.resolve({});
        return Promise.all(postIds.map(function (id) {
          return db.collection("posts").doc(id).collection("likes")
            .doc(user.uid).get()
            .then(function (d) { return d.exists ? id : null; })
            .catch(function () { return null; });
        })).then(function (ids) {
          var out = {};
          ids.forEach(function (id) { if (id) out[id] = true; });
          return out;
        });
      },
      report: function (user, target) {
        return db.collection("reports").add({
          postId: target.postId, commentId: target.commentId || null,
          reason: target.reason, reporterId: user.uid,
          status: "open", createdAt: FV.serverTimestamp()
        });
      },
      reportsCount: function () {
        return db.collection("reports").where("status", "==", "open")
          .limit(100).get().then(function (s) { return s.size; });
      }
    };
  }

  function mockAdapter() {
    var now = Date.now();
    var posts = [
      { id: "m1", title: "CSE-2101 assignment 2 — which format?",
        body: "Teacher said follow the department format but the sample in class had no references page.\nDo we add references or not?",
        category: "cse", authorId: "u1", authorName: "Tanvir Hasan",
        authorPhoto: "", createdAt: now - 36e5 * 3, updatedAt: now - 36e5,
        commentCount: 2, likeCount: 5 },
      { id: "m2", title: "Library timing during semester break?",
        body: "Is the central library open this week? Need previous year questions.",
        category: "general", authorId: "u2", authorName: "Sharmin Akter",
        authorPhoto: "", createdAt: now - 36e5 * 26, updatedAt: now - 36e5 * 26,
        commentCount: 0, likeCount: 2 },
      { id: "m3", title: "EEE lab report cover — group members list?",
        body: "For group lab reports, do all member names go on the cover or only the submitter?",
        category: "eee", authorId: "u3", authorName: "Rifat Chowdhury",
        authorPhoto: "", createdAt: now - 36e5 * 50, updatedAt: now - 36e5 * 49,
        commentCount: 1, likeCount: 3 }
    ];
    var comments = {
      m1: [
        { id: "c1", body: "Add references. Our section teacher cut marks for missing it last term.",
          authorId: "u4", authorName: "Nusrat Jahan", authorPhoto: "",
          createdAt: now - 36e5 * 2 },
        { id: "c2", body: "Same here — references page after conclusion.",
          authorId: "u2", authorName: "Sharmin Akter", authorPhoto: "",
          createdAt: now - 36e5 }
      ],
      m3: [
        { id: "c3", body: "All members, with IDs. One cover per group.",
          authorId: "u1", authorName: "Tanvir Hasan", authorPhoto: "",
          createdAt: now - 36e5 * 49 }
      ]
    };
    var user = null, liked = {}, seq = 100;
    return {
      mock: true,
      init: function (onUser) { this._onUser = onUser; onUser(null); },
      signIn: function () {
        user = { uid: "mock-me", name: "Demo Student",
                 email: "demo@example.com", photo: "" };
        this._onUser(user); return Promise.resolve();
      },
      signOut: function () { user = null; this._onUser(null); return Promise.resolve(); },
      listPosts: function (opts) {
        var list = posts.filter(function (p) {
          return opts.category === "all" || p.category === opts.category;
        }).slice().sort(function (a, b) {
          return (opts.sort === "active" ? b.updatedAt - a.updatedAt
                                         : b.createdAt - a.createdAt);
        });
        return Promise.resolve({ posts: list, cursor: null, hasMore: false });
      },
      getPost: function (id) {
        return Promise.resolve(posts.find(function (p) { return p.id === id; }) || null);
      },
      listComments: function (id) {
        return Promise.resolve((comments[id] || []).slice());
      },
      createPost: function (u, data) {
        var p = { id: "m" + (++seq), title: data.title, body: data.body,
          category: data.category, authorId: u.uid, authorName: u.name,
          authorPhoto: "", createdAt: Date.now(), updatedAt: Date.now(),
          commentCount: 0, likeCount: 0 };
        posts.unshift(p); comments[p.id] = [];
        return Promise.resolve(p.id);
      },
      createComment: function (u, postId, body) {
        var c = { id: "c" + (++seq), body: body, authorId: u.uid,
          authorName: u.name, authorPhoto: "", createdAt: Date.now() };
        (comments[postId] = comments[postId] || []).push(c);
        var p = posts.find(function (x) { return x.id === postId; });
        if (p) { p.commentCount++; p.updatedAt = Date.now(); }
        return Promise.resolve(c.id);
      },
      deletePost: function (id) {
        posts = posts.filter(function (p) { return p.id !== id; });
        return Promise.resolve();
      },
      deleteComment: function (postId, cid) {
        comments[postId] = (comments[postId] || [])
          .filter(function (c) { return c.id !== cid; });
        var p = posts.find(function (x) { return x.id === postId; });
        if (p) p.commentCount = Math.max(0, p.commentCount - 1);
        return Promise.resolve();
      },
      toggleLike: function (u, post) {
        liked[post.id] = !liked[post.id];
        post.likeCount += liked[post.id] ? 1 : -1;
        return Promise.resolve({ liked: !!liked[post.id], likeCount: post.likeCount });
      },
      likedSet: function () { return Promise.resolve(Object.assign({}, liked)); },
      report: function () { return Promise.resolve(); },
      reportsCount: function () { return Promise.resolve(0); }
    };
  }

  var adapter = window.__FOLIO_FORUM_MOCK__ ? mockAdapter() : firebaseAdapter();

  /* ================= rendering ================= */
  function actionBtn(label, cls, fn) {
    var b = el("button", "post-action " + (cls || ""), label);
    b.type = "button";
    b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
    return b;
  }
  function requireUser(noteEl) {
    if (state.user) return true;
    var msg = "Sign in with Google first — reading is free for everyone.";
    if (noteEl) noteEl.textContent = msg; else banner(msg);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return false;
  }
  function reportTarget(postId, commentId) {
    if (!requireUser()) return;
    var reason = window.prompt(
      "Why are you reporting this? (spam, abuse, personal info…)");
    if (reason == null) return;
    adapter.report(state.user, {
      postId: postId, commentId: commentId,
      reason: String(reason).slice(0, 300) || "No reason given"
    }).then(function () {
      banner("Thanks — reported. The admin will review it.");
    }).catch(function () {
      banner("Report failed. Please try again.");
    });
  }
  function postActions(post, inThread) {
    var row = el("div", "post-actions");
    var likeBtn = actionBtn(
      (state.liked[post.id] ? "♥ Helpful " : "♡ Helpful ") + post.likeCount,
      state.liked[post.id] ? "liked" : "", function () {
        if (!requireUser()) return;
        adapter.toggleLike(state.user, post).then(function (res) {
          post.likeCount = res.likeCount;
          if (res.liked) state.liked[post.id] = true;
          else delete state.liked[post.id];
          renderAll();
        }).catch(function () { banner("Could not save your like."); });
      });
    row.appendChild(likeBtn);
    row.appendChild(el("span", "post-count",
      "💬 " + post.commentCount +
      (post.commentCount === 1 ? " comment" : " comments")));
    if (state.user && (state.user.uid === post.authorId || isAdmin())) {
      row.appendChild(actionBtn("Delete", "danger", function () {
        if (!window.confirm("Delete this post permanently?")) return;
        adapter.deletePost(post.id).then(function () {
          banner("Post deleted.");
          if (inThread) { location.hash = ""; }
          loadPosts(true);
        }).catch(function () { banner("Delete failed."); });
      }));
    } else {
      row.appendChild(actionBtn("Report", "", function () {
        reportTarget(post.id, null);
      }));
    }
    return row;
  }
  function renderList() {
    var list = $("postList");
    list.innerHTML = "";
    var q = state.search.trim().toLowerCase();
    var visible = state.posts.filter(function (p) {
      return !q || (p.title + " " + p.body + " " + p.authorName)
        .toLowerCase().indexOf(q) >= 0;
    });
    if (!visible.length) {
      list.appendChild(el("div", "forum-empty",
        state.posts.length
          ? "No loaded posts match your search."
          : "No posts here yet. Be the first to ask something."));
    }
    visible.forEach(function (post) {
      var card = el("article", "post-card");
      card.tabIndex = 0;
      card.setAttribute("role", "link");
      card.setAttribute("aria-label", post.title);
      card.appendChild(metaLine(post));
      card.appendChild(el("h3", "post-title", post.title));
      var body = el("p", "post-body", post.body);
      card.appendChild(body);
      card.appendChild(postActions(post, false));
      var open = function () { location.hash = "#post/" + post.id; };
      card.addEventListener("click", open);
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter") open();
      });
      list.appendChild(card);
    });
    $("loadMoreBtn").hidden = !state.hasMore;
  }
  function renderThread() {
    var post = state.thread;
    if (!post) return;
    var box = $("threadPost");
    box.innerHTML = "";
    box.appendChild(metaLine(post));
    box.appendChild(el("h2", "thread-title", post.title));
    box.appendChild(el("p", "post-body full", post.body));
    box.appendChild(postActions(post, true));
    $("commentsTitle").textContent =
      "Comments (" + state.comments.length + ")";
    var list = $("commentList");
    list.innerHTML = "";
    if (!state.comments.length) {
      list.appendChild(el("div", "forum-empty",
        "No comments yet. Help a fellow student out."));
    }
    state.comments.forEach(function (c) {
      var card = el("article", "comment-card");
      var meta = el("div", "post-meta");
      meta.appendChild(avatar(c));
      meta.appendChild(el("span", "post-author", c.authorName || "Student"));
      meta.appendChild(el("span", "post-dot", "·"));
      meta.appendChild(el("span", null, ago(c.createdAt)));
      card.appendChild(meta);
      card.appendChild(el("p", "post-body full", c.body));
      var row = el("div", "post-actions");
      if (state.user && (state.user.uid === c.authorId || isAdmin())) {
        row.appendChild(actionBtn("Delete", "danger", function () {
          if (!window.confirm("Delete this comment?")) return;
          adapter.deleteComment(post.id, c.id).then(function () {
            openThread(post.id);
          }).catch(function () { banner("Delete failed."); });
        }));
      } else {
        row.appendChild(actionBtn("Report", "", function () {
          reportTarget(post.id, c.id);
        }));
      }
      card.appendChild(row);
      list.appendChild(card);
    });
  }
  function renderAll() {
    if (state.thread) renderThread(); else renderList();
  }

  /* ================= data flow ================= */
  function loadPosts(reset) {
    if (!adapter || state.loading) return;
    state.loading = true;
    $("listStatus").textContent = "Loading posts…";
    adapter.listPosts({
      category: state.category, sort: state.sort,
      cursor: reset ? null : state.cursor
    }).then(function (res) {
      state.posts = reset ? res.posts : state.posts.concat(res.posts);
      state.cursor = res.cursor; state.hasMore = res.hasMore;
      $("listStatus").textContent = "";
      return adapter.likedSet(state.user,
        state.posts.map(function (p) { return p.id; }));
    }).then(function (liked) {
      state.liked = liked || {};
      state.loading = false;
      renderList();
    }).catch(function (err) {
      state.loading = false;
      $("listStatus").textContent =
        "Could not load posts. Check your connection and refresh." +
        (err && err.code === "failed-precondition"
          ? " (Admin: Firestore needs a composite index for this filter.)"
          : "");
    });
  }
  function openThread(id) {
    if (!adapter) return;
    $("listView").hidden = true;
    $("threadView").hidden = false;
    $("threadPost").innerHTML = "";
    $("threadPost").appendChild(el("p", "forum-status", "Loading…"));
    Promise.all([adapter.getPost(id), adapter.listComments(id)])
      .then(function (res) {
        if (!res[0]) {
          banner("That post no longer exists.");
          location.hash = "";
          return;
        }
        state.thread = res[0];
        state.comments = res[1];
        return adapter.likedSet(state.user, [id]).then(function (liked) {
          Object.assign(state.liked, liked || {});
          renderThread();
          window.scrollTo(0, 0);
        });
      }).catch(function () {
        banner("Could not load that post.");
      });
  }
  function route() {
    var m = location.hash.match(/^#post\/(.+)$/);
    if (m) { openThread(decodeURIComponent(m[1])); return; }
    state.thread = null;
    $("threadView").hidden = true;
    $("listView").hidden = false;
    if (state.ready) loadPosts(true); else renderList();
  }
  window.addEventListener("hashchange", route);

  /* ================= controls ================= */
  var catsWrap = $("forumCats");
  [{ slug: "all", label: "All" }].concat(CATEGORIES).forEach(function (c) {
    var b = el("button", "cat-btn", c.label);
    b.type = "button";
    if (c.title) b.title = c.title;
    b.dataset.cat = c.slug;
    b.setAttribute("aria-pressed", c.slug === "all" ? "true" : "false");
    b.addEventListener("click", function () {
      state.category = c.slug;
      catsWrap.querySelectorAll(".cat-btn").forEach(function (x) {
        x.setAttribute("aria-pressed",
          x.dataset.cat === c.slug ? "true" : "false");
      });
      loadPosts(true);
    });
    catsWrap.appendChild(b);
  });
  var postCat = $("postCategory");
  CATEGORIES.forEach(function (c) {
    var o = document.createElement("option");
    o.value = c.slug;
    o.textContent = c.title ? c.label + " — " + c.title : c.label;
    postCat.appendChild(o);
  });
  $("searchInput").addEventListener("input", function () {
    state.search = this.value; renderList();
  });
  $("sortSelect").addEventListener("change", function () {
    state.sort = this.value; loadPosts(true);
  });
  $("loadMoreBtn").addEventListener("click", function () { loadPosts(false); });
  $("backBtn").addEventListener("click", function () { location.hash = ""; });

  $("newPostBtn").addEventListener("click", function () {
    if (!requireUser()) return;
    $("composeForm").hidden = false;
    if (state.category !== "all") postCat.value = state.category;
    $("postTitle").focus();
  });
  $("composeCancel").addEventListener("click", function () {
    $("composeForm").hidden = true;
  });
  $("composeForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!requireUser($("composeNote"))) return;
    var wait = POST_COOLDOWN_MS - (Date.now() - state.lastPostAt);
    if (state.lastPostAt && wait > 0) {
      $("composeNote").textContent =
        "Please wait " + Math.ceil(wait / 1000) + "s between posts.";
      return;
    }
    var title = $("postTitle").value.trim();
    var body = $("postBody").value.trim();
    if (title.length < 5 || body.length < 2) {
      $("composeNote").textContent = "Give your post a clear title and details.";
      return;
    }
    $("postSubmit").disabled = true;
    adapter.createPost(state.user, {
      title: title.slice(0, 140), body: body.slice(0, 5000),
      category: postCat.value
    }).then(function (id) {
      state.lastPostAt = Date.now();
      $("postSubmit").disabled = false;
      $("composeForm").hidden = true;
      $("postTitle").value = ""; $("postBody").value = "";
      $("composeNote").textContent = "";
      banner("Posted. Thanks for helping the community.");
      location.hash = "#post/" + id;
      loadPosts(true);
    }).catch(function () {
      $("postSubmit").disabled = false;
      $("composeNote").textContent = "Posting failed. Please try again.";
    });
  });
  $("commentForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!state.thread) return;
    if (!requireUser($("commentNote"))) return;
    var wait = COMMENT_COOLDOWN_MS - (Date.now() - state.lastCommentAt);
    if (state.lastCommentAt && wait > 0) {
      $("commentNote").textContent =
        "Please wait " + Math.ceil(wait / 1000) + "s between comments.";
      return;
    }
    var body = $("commentBody").value.trim();
    if (!body) return;
    $("commentSubmit").disabled = true;
    adapter.createComment(state.user, state.thread.id, body.slice(0, 2000))
      .then(function () {
        state.lastCommentAt = Date.now();
        $("commentSubmit").disabled = false;
        $("commentBody").value = "";
        $("commentNote").textContent = "";
        openThread(state.thread.id);
      }).catch(function () {
        $("commentSubmit").disabled = false;
        $("commentNote").textContent = "Comment failed. Please try again.";
      });
  });

  /* ================= auth / boot ================= */
  function onUser(user) {
    state.user = user;
    $("signInBtn").hidden = !!user;
    $("forumUser").hidden = !user;
    if (user) {
      $("forumUserName").textContent = user.name;
      var photo = $("forumUserPhoto");
      if (user.photo) { photo.src = user.photo; photo.hidden = false; }
      else photo.hidden = true;
      $("adminBadge").hidden = !isAdmin();
      if (isAdmin() && adapter.reportsCount) {
        adapter.reportsCount().then(function (n) {
          if (n) banner("Admin: " + n + " open report" +
            (n > 1 ? "s" : "") + " to review in Firebase Console.");
        }).catch(function () {});
      }
    }
    if (state.ready) { loadPosts(true); if (state.thread) renderThread(); }
  }
  $("signInBtn").addEventListener("click", function () {
    if (!adapter) return;
    adapter.signIn().catch(function (err) {
      if (err && err.code === "auth/popup-closed-by-user") return;
      banner("Sign-in failed. Please try again.");
    });
  });
  $("signOutBtn").addEventListener("click", function () {
    if (adapter) adapter.signOut();
  });

  if (!adapter) {
    banner("The student forum is launching soon. " +
      "Meanwhile, the Cover Creator is fully open — no account needed.");
    $("signInBtn").disabled = true;
    $("newPostBtn").disabled = true;
    $("listStatus").textContent = "";
    $("postList").appendChild(el("div", "forum-empty",
      "Forum posts will appear here once it launches."));
  } else {
    if (adapter.mock) {
      banner("Preview mode — sample posts for testing, not real students.");
    }
    adapter.init(onUser);
    state.ready = true;
    loadPosts(true);
    route();
  }
})();
