/* HTTP client for the Python API. */
(function () {
  "use strict";

  async function request(path, options = {}) {
    if (window.location.protocol === "file:") {
      throw new Error("Run Start_DailyTrolly.command first; do not open index.html directly.");
    }

    const headers = new Headers(options.headers || {});
    const init = {
      method: options.method || "GET",
      credentials: "same-origin",
      headers,
    };
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
      init.body = JSON.stringify(options.body);
    }

    const response = await fetch(path, init);
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json()
      : {};
    if (!response.ok) {
      const error = new Error(payload.error || `Request failed (${response.status}).`);
      error.status = response.status;
      error.code = payload.code || "request_failed";
      throw error;
    }
    return payload;
  }

  window.DailyTrollyApi = { request };
})();
