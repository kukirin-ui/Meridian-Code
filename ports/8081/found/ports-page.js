// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 27-31 (role)
  function role(port, raw, big) {
    var r = ROLE[port]; raw = raw || {}; if (!r || !big) return {};
    var out = {}; if (raw.cores === undefined || raw.cores === "") { out.cores = r.cores; if (raw.threads === undefined || raw.threads === "") out.threads = r.threads; }
    return out;
  }

// found: clean-meridian@26d29d4 apps/chat/web/ports-page.js lines 96-96 (label)
  function label(v) { var f = PROFILES.find(function (p) { return p[0] === v; }); return f ? f[1] : v; }
