(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;

  async function apiGet(url) {
    const res = await fetch(url, { cache: "no-store" });
    return res.json();
  }

  async function apiPost(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    return res.json();
  }

  async function ensureSegmentsLoaded(force = false) {
    if (!force && ed.segments.length > 0) return;
    try {
      const sResp = await apiGet("/api/tsw/network/segments");
      if (sResp && sResp.ok && Array.isArray(sResp.segments)) {
        ed.segments = sResp.segments.slice().sort((a, b) => String(a.segmentId).localeCompare(String(b.segmentId)));
      }
    } catch {
      fn.setStatus(fn.t("ed.api.segmentsLoadErr"), "err");
    }
  }

  async function fetchPendingSummary() {
    try {
      const resp = await apiGet("/api/tsw/calib/pending");
      if (resp && resp.ok && resp.pending) {
        ed.pending = resp.pending;
        fn.updateCalibBadge(resp.pending);
        return resp.pending;
      }
    } catch (_) {}
    return null;
  }

  fn.apiGet = apiGet;
  fn.apiPost = apiPost;
  fn.ensureSegmentsLoaded = ensureSegmentsLoaded;
  fn.fetchPendingSummary = fetchPendingSummary;
})();
