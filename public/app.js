const tokenKey = 'todo-auth-token';
let currentFilter = 'all';

const authView = document.querySelector('#auth-view');
const tasksView = document.querySelector('#tasks-view');
const logoutButton = document.querySelector('#logout-button');
const authError = document.querySelector('#auth-error');
const taskError = document.querySelector('#task-error');
const taskList = document.querySelector('#task-list');
const emptyState = document.querySelector('#empty-state');

function showError(element, message) {
  element.textContent = message;
  element.classList.remove('hidden');
}

function clearError(element) {
  element.textContent = '';
  element.classList.add('hidden');
}

async function api(path, options = {}) {
  const token = localStorage.getItem(tokenKey);
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(path, { ...options, headers });
  if (response.status === 204) return null;

  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Erro na requisição');
  return data;
}

function setAuthenticated(authenticated) {
  authView.classList.toggle('hidden', authenticated);
  tasksView.classList.toggle('hidden', !authenticated);
  logoutButton.classList.toggle('hidden', !authenticated);
}

function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.querySelector('#login-tab').classList.toggle('active', isLogin);
  document.querySelector('#register-tab').classList.toggle('active', !isLogin);
  document.querySelector('#login-form').classList.toggle('hidden', !isLogin);
  document.querySelector('#register-form').classList.toggle('hidden', isLogin);
  clearError(authError);
}

document.querySelector('#login-tab').addEventListener('click', () => switchAuthTab('login'));
document.querySelector('#register-tab').addEventListener('click', () => switchAuthTab('register'));

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(authError);
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.querySelector('#login-email').value,
        password: document.querySelector('#login-password').value,
      }),
    });
    localStorage.setItem(tokenKey, data.token);
    setAuthenticated(true);
    await loadTasks();
  } catch (error) {
    showError(authError, error.message);
  }
});

document.querySelector('#register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(authError);
  try {
    await api('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.querySelector('#register-name').value,
        email: document.querySelector('#register-email').value,
        password: document.querySelector('#register-password').value,
      }),
    });
    switchAuthTab('login');
    document.querySelector('#login-email').value = document.querySelector('#register-email').value;
    showError(authError, 'Conta criada. Agora você pode entrar.');
  } catch (error) {
    showError(authError, error.message);
  }
});

logoutButton.addEventListener('click', () => {
  localStorage.removeItem(tokenKey);
  setAuthenticated(false);
});

document.querySelector('#task-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(taskError);
  try {
    await api('/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: document.querySelector('#task-title').value,
        description: document.querySelector('#task-description').value,
      }),
    });
    event.target.reset();
    await loadTasks();
  } catch (error) {
    showError(taskError, error.message);
  }
});

document.querySelectorAll('.filter').forEach((button) => {
  button.addEventListener('click', async () => {
    currentFilter = button.dataset.filter;
    document.querySelectorAll('.filter').forEach((item) =>
      item.classList.toggle('active', item === button));
    await loadTasks();
  });
});

async function loadTasks() {
  clearError(taskError);
  try {
    let path = '/tasks';
    if (currentFilter === 'pending') path += '?completed=false';
    if (currentFilter === 'completed') path += '?completed=true';
    const tasks = await api(path);
    renderTasks(tasks);
  } catch (error) {
    if (error.message.includes('Token')) {
      localStorage.removeItem(tokenKey);
      setAuthenticated(false);
    }
    showError(taskError, error.message);
  }
}

function renderTasks(tasks) {
  taskList.replaceChildren();
  emptyState.classList.toggle('hidden', tasks.length !== 0);
  const template = document.querySelector('#task-template');

  tasks.forEach((task) => {
    const item = template.content.firstElementChild.cloneNode(true);
    item.dataset.id = task.id;
    item.classList.toggle('completed', task.completed);
    item.querySelector('.task-title').textContent = task.title;
    item.querySelector('.task-description').textContent = task.description;
    item.querySelector('.task-description').classList.toggle('hidden', !task.description);

    const completed = item.querySelector('.task-completed');
    completed.checked = task.completed;
    completed.addEventListener('change', () => updateTask(task.id, {
      completed: completed.checked,
    }));

    item.querySelector('.edit-button').addEventListener('click', () => editTask(task));
    item.querySelector('.delete-button').addEventListener('click', () => deleteTask(task.id));
    taskList.append(item);
  });
}

async function updateTask(id, updates) {
  clearError(taskError);
  try {
    await api(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    await loadTasks();
  } catch (error) {
    showError(taskError, error.message);
  }
}

async function editTask(task) {
  const title = prompt('Novo título:', task.title);
  if (title === null) return;
  const description = prompt('Nova descrição:', task.description);
  if (description === null) return;

  await updateTask(task.id, { title, description });
}

async function deleteTask(id) {
  if (!confirm('Excluir esta tarefa?')) return;
  clearError(taskError);
  try {
    await api(`/tasks/${id}`, { method: 'DELETE' });
    await loadTasks();
  } catch (error) {
    showError(taskError, error.message);
  }
}

if (localStorage.getItem(tokenKey)) {
  setAuthenticated(true);
  loadTasks();
} else {
  setAuthenticated(false);
}
