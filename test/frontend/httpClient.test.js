'use strict';

const assert = require('assert');
const http = require('http');
const sinon = require('sinon');
require('./setup');

const api = require('../../frontend/src/api');
const createHTTPClient = require('../../frontend/src/httpClient');

describe('frontend HTTP client', function() {
  let server;
  let baseURL;
  let requests;
  let reply;

  before(async function() {
    server = http.createServer(async(req, res) => {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
      }
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.writeHead(reply.status);
      res.end(reply.body);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseURL = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(async function() {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(function() {
    requests = [];
    reply = { status: 200, body: '{"ok":true}' };
  });

  afterEach(function() {
    sinon.restore();
  });

  it('sends JSON with the current access token and parses the response', async function() {
    const client = createHTTPClient(`${baseURL}/`);
    sinon.stub(window.localStorage, 'getItem').returns('my-token');

    const res = await client.post('/Model/getDocument', { model: 'Test' });

    assert.deepStrictEqual(res, { status: 200, data: { ok: true } });
    assert.strictEqual(requests[0].method, 'POST');
    assert.strictEqual(requests[0].url, '/api/Model/getDocument');
    assert.strictEqual(requests[0].headers.authorization, 'my-token');
    assert.strictEqual(requests[0].headers['content-type'], 'application/json');
    assert.deepStrictEqual(JSON.parse(requests[0].body), { model: 'Test' });
  });

  it('omits the body, content type, and authorization when there are none', async function() {
    await createHTTPClient(baseURL).get('/status');

    assert.strictEqual(requests[0].method, 'GET');
    assert.strictEqual(requests[0].body, '');
    assert.ok(!('content-type' in requests[0].headers));
    assert.ok(!('authorization' in requests[0].headers));
  });

  it('requests the base URL as is for an empty path', async function() {
    await createHTTPClient(baseURL).post('', { action: 'status' });

    assert.strictEqual(requests[0].url, '/api');
  });

  it('leaves non-JSON and empty responses as strings', async function() {
    const client = createHTTPClient(baseURL);

    reply.body = 'plain text';
    assert.strictEqual((await client.get('/status')).data, 'plain text');
    reply.body = '';
    assert.strictEqual((await client.get('/status')).data, '');
  });

  it('rejects with the response status and data for error statuses', async function() {
    reply = { status: 403, body: '{"message":"Not authorized"}' };

    await assert.rejects(createHTTPClient(baseURL).post('/me', {}), err => {
      assert.strictEqual(err.message, 'Request failed with status code 403');
      assert.deepStrictEqual(err.response, { status: 403, data: { message: 'Not authorized' } });
      return true;
    });
  });

  it('includes the server message and endpoint in `api` errors', async function() {
    const fetchStub = sinon.stub(global, 'fetch');

    fetchStub.resolves(new Response('{"message":"Model not found"}', { status: 500 }));
    await assert.rejects(api.Model.getDocument({}), { message: 'Error in post /Model/getDocument: Model not found' });

    fetchStub.resolves(new Response('Bad Gateway', { status: 502 }));
    await assert.rejects(api.status(), { message: 'Error in get /status: Bad Gateway' });

    fetchStub.resolves(new Response('{"code":1}', { status: 500 }));
    await assert.rejects(api.status(), err => err.response.data.code === 1);
  });
});
