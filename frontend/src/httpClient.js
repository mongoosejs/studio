'use strict';

// Minimal JSON client on top of `fetch()`. Responses resolve to `{ status, data }`. Non-2xx
// responses go to `onError()` as an error with `config` and `response` properties.
module.exports = function createHTTPClient(baseURL, onError) {
  async function request(method, url, body) {
    const headers = { Accept: 'application/json, text/plain, */*' };
    const accessToken = window.localStorage.getItem('_mongooseStudioAccessToken') || null;
    if (accessToken) {
      headers.Authorization = accessToken;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url ? baseURL.replace(/\/+$/, '') + url : baseURL, {
      method: method.toUpperCase(),
      headers,
      body: JSON.stringify(body)
    });

    // Some responses are plain text, like errors from proxies, so parse based on the content
    let data = await res.text();
    try {
      data = JSON.parse(data);
    } catch (err) {
      // Not JSON, leave `data` as a string
    }

    const response = { status: res.status, data };
    if (!res.ok) {
      const err = new Error(`Request failed with status code ${res.status}`);
      err.config = { method, url };
      err.response = response;
      if (onError) {
        onError(err);
      }
      throw err;
    }

    return response;
  }

  return {
    get: url => request('get', url),
    post: (url, body) => request('post', url, body),
    put: (url, body) => request('put', url, body)
  };
};
