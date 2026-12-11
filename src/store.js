const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function createStore(filePath) {
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });

  let data = { users: [], tasks: [] };
  if (fs.existsSync(filePath)) {
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } else {
    persist();
  }

  function persist() {
    const temporary = `${filePath}.tmp-${process.pid}`;
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2));
    fs.renameSync(temporary, filePath);
  }

  return {
    createId: () => crypto.randomUUID(),
    findUserByEmail(email) {
      return data.users.find((user) => user.email === email);
    },
    addUser(user) {
      if (data.users.some((existing) => existing.email === user.email)) {
        return false;
      }
      data.users.push(user);
      persist();
      return true;
    },
    findTask(id, userId) {
      return data.tasks.find((task) => task.id === id && task.userId === userId);
    },
    listTasks(userId, completed) {
      return data.tasks.filter((task) =>
        task.userId === userId
        && (completed === undefined || task.completed === completed));
    },
    addTask(task) {
      data.tasks.push(task);
      persist();
    },
    updateTask(id, userId, updates) {
      const task = this.findTask(id, userId);
      if (!task) return null;
      const currentUpdatedAt = Date.parse(task.updatedAt);
      const nextUpdatedAt = Math.max(Date.now(), currentUpdatedAt + 1);
      Object.assign(task, updates, { updatedAt: new Date(nextUpdatedAt).toISOString() });
      persist();
      return task;
    },
    deleteTask(id, userId) {
      const index = data.tasks.findIndex((task) =>
        task.id === id && task.userId === userId);
      if (index === -1) return false;
      data.tasks.splice(index, 1);
      persist();
      return true;
    },
  };
}

module.exports = { createStore };
