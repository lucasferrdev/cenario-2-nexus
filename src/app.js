const path = require('path');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createStore } = require('./store');

const app = express();
const store = createStore(process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json'));
const jwtSecret = process.env.JWT_SECRET || 'development-secret-change-me';

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

function validEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function auth(req, res, next) {
  const header = req.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return sendError(res, 401, 'Token de autenticação obrigatório');
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, jwtSecret);
    req.userId = payload.userId;
    return next();
  } catch {
    return sendError(res, 401, 'Token inválido');
  }
}

function validateTaskInput(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Corpo da requisição inválido';
  }

  const allowed = ['title', 'description', 'completed'];
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    return 'Campos inválidos';
  }

  if (partial && Object.keys(body).length === 0) {
    return 'Informe ao menos um campo para atualizar';
  }

  if ('title' in body && (typeof body.title !== 'string'
    || body.title.trim().length < 1 || body.title.length > 100)) {
    return 'O título deve ter entre 1 e 100 caracteres';
  }

  if ('description' in body && typeof body.description !== 'string') {
    return 'A descrição deve ser uma string';
  }

  if ('completed' in body && typeof body.completed !== 'boolean') {
    return 'O campo completed deve ser booleano';
  }

  if (!partial && !('title' in body)) {
    return 'O título é obrigatório';
  }

  return null;
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/auth/register', async (req, res) => {
  const { name, email, password } = req.body || {};

  if (typeof name !== 'string' || name.trim().length === 0) {
    return sendError(res, 400, 'O nome é obrigatório');
  }
  if (!validEmail(email)) {
    return sendError(res, 400, 'E-mail inválido');
  }
  if (typeof password !== 'string' || password.length < 6) {
    return sendError(res, 400, 'A senha deve ter no mínimo 6 caracteres');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (store.findUserByEmail(normalizedEmail)) {
    return sendError(res, 409, 'E-mail já cadastrado');
  }

  const user = {
    id: store.createId(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: await bcrypt.hash(password, 10),
  };
  if (!store.addUser(user)) {
    return sendError(res, 409, 'E-mail já cadastrado');
  }

  return res.status(201).json({
    id: user.id,
    name: user.name,
    email: user.email,
  });
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const user = validEmail(email)
    ? store.findUserByEmail(email.trim().toLowerCase())
    : null;

  if (!user || typeof password !== 'string'
    || !(await bcrypt.compare(password, user.passwordHash))) {
    return sendError(res, 401, 'Credenciais inválidas');
  }

  const token = jwt.sign({ userId: user.id }, jwtSecret, { expiresIn: '7d' });
  return res.json({ token });
});

app.post('/tasks', auth, (req, res) => {
  const validationError = validateTaskInput(req.body);
  if (validationError) {
    return sendError(res, 400, validationError);
  }

  const now = new Date().toISOString();
  const task = {
    id: store.createId(),
    userId: req.userId,
    title: req.body.title.trim(),
    description: req.body.description || '',
    completed: false,
    createdAt: now,
    updatedAt: now,
  };
  store.addTask(task);
  return res.status(201).json(toPublicTask(task));
});

app.get('/tasks', auth, (req, res) => {
  let completed;
  if (req.query.completed !== undefined) {
    if (req.query.completed === 'true') completed = true;
    else if (req.query.completed === 'false') completed = false;
    else return sendError(res, 400, 'O filtro completed deve ser true ou false');
  }

  const tasks = store.listTasks(req.userId, completed);
  return res.json(tasks.map(toPublicTask));
});

app.get('/tasks/:id', auth, (req, res) => {
  const task = store.findTask(req.params.id, req.userId);
  if (!task) return sendError(res, 404, 'Tarefa não encontrada');
  return res.json(toPublicTask(task));
});

app.put('/tasks/:id', auth, (req, res) => {
  const validationError = validateTaskInput(req.body, true);
  if (validationError) {
    return sendError(res, 400, validationError);
  }

  const task = store.findTask(req.params.id, req.userId);
  if (!task) return sendError(res, 404, 'Tarefa não encontrada');

  const updates = {};
  if ('title' in req.body) updates.title = req.body.title.trim();
  if ('description' in req.body) updates.description = req.body.description;
  if ('completed' in req.body) updates.completed = req.body.completed;

  const updated = store.updateTask(task.id, req.userId, updates);
  return res.json(toPublicTask(updated));
});

app.delete('/tasks/:id', auth, (req, res) => {
  if (!store.deleteTask(req.params.id, req.userId)) {
    return sendError(res, 404, 'Tarefa não encontrada');
  }
  return res.status(204).send();
});

function toPublicTask(task) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    completed: task.completed,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

app.use((_req, res) => {
  sendError(res, 404, 'Rota não encontrada');
});

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return sendError(res, 400, 'JSON inválido');
  }
  return sendError(res, 500, 'Erro interno do servidor');
});

module.exports = app;
