const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-api-'));
process.env.DATA_FILE = path.join(tempDirectory, 'db.json');
process.env.JWT_SECRET = 'test-secret';

const app = require('../src/app');

async function request(baseUrl, route, options = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = response.status === 204 ? null : await response.json();
  return { response, body };
}

test('API completa', async (t) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  let result = await request(baseUrl, '/health');
  assert.equal(result.response.status, 200);
  assert.deepEqual(result.body, { status: 'ok' });

  result = await request(baseUrl, '/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Ana', email: 'ana@example.com', password: 'senha123' }),
  });
  assert.equal(result.response.status, 201);
  assert.deepEqual(Object.keys(result.body).sort(), ['email', 'id', 'name']);

  result = await request(baseUrl, '/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Ana', email: 'ana@example.com', password: 'senha123' }),
  });
  assert.equal(result.response.status, 409);
  assert.equal(typeof result.body.error, 'string');

  result = await request(baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'ana@example.com', password: 'senha123' }),
  });
  assert.equal(result.response.status, 200);
  const token = result.body.token;

  result = await request(baseUrl, '/tasks');
  assert.equal(result.response.status, 401);

  const authHeaders = { Authorization: `Bearer ${token}` };
  result = await request(baseUrl, '/tasks', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ title: 'Estudar', description: 'Node.js' }),
  });
  assert.equal(result.response.status, 201);
  assert.equal(result.body.completed, false);
  const taskId = result.body.id;

  result = await request(baseUrl, '/tasks', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ title: 'Comprar café' }),
  });
  assert.equal(result.response.status, 201);

  result = await request(baseUrl, '/tasks?completed=false', { headers: authHeaders });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.length, 2);

  result = await request(baseUrl, `/tasks/${taskId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ completed: true }),
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.completed, true);

  result = await request(baseUrl, '/tasks?completed=true', { headers: authHeaders });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.length, 1);

  result = await request(baseUrl, `/tasks/${taskId}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  assert.equal(result.response.status, 204);
  assert.equal(result.body, null);

  result = await request(baseUrl, `/tasks/${taskId}`, { headers: authHeaders });
  assert.equal(result.response.status, 404);

  result = await request(baseUrl, '/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Bia', email: 'bia@example.com', password: 'senha456' }),
  });
  assert.equal(result.response.status, 201);
  result = await request(baseUrl, '/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'bia@example.com', password: 'senha456' }),
  });
  const otherToken = result.body.token;

  result = await request(baseUrl, '/tasks', {
    headers: { Authorization: `Bearer ${otherToken}` },
  });
  assert.deepEqual(result.body, []);
});
