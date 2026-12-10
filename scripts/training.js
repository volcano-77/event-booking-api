const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

const project = path.resolve(__dirname, '..');
const runtime = path.join(project, '.runtime', 'training');
const stateFile = path.join(runtime, 'training-state.json');
const environmentFile = path.join(runtime, 'training.postman_environment.local.json');
const host = '127.0.0.1';
const apiPort = 3000;
const dbPort = 13306;
const baseUrl = 'http://localhost:' + apiPort;
const database = 'event_booking_training';
const appUser = 'training_app';
const reader = 'training_reader';
const accounts = [
  ['organizer_a', 'organizer_a@example.test', 'organizer'],
  ['organizer_b', 'organizer_b@example.test', 'organizer'],
  ['user_a', 'user_a@example.test', 'user'],
  ['user_b', 'user_b@example.test', 'user'],
];

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

function close(server) {
  return new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections?.();
  });
}

function loadState(reset) {
  if (!reset && fs.existsSync(stateFile)) {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (!/^[a-f\d-]{36}$/.test(state.id)) throw new Error('Invalid training instance ID.');
    if (state.demo) return { state, fresh: false, saveState: false };
    if (fs.existsSync(environmentFile)) {
      const environment = JSON.parse(fs.readFileSync(environmentFile, 'utf8'));
      state.demo = environment.values.find(entry => entry.key === 'userPassword')?.value;
    }
    if (!state.demo) throw new Error('Existing test account password is missing. Restore the local Postman environment or use npm run training:reset to start a fresh data directory.');
    return { state, fresh: false, saveState: true };
  }
  const password = () => randomBytes(24).toString('hex');
  return {
    state: { id: randomUUID(), admin: password(), app: password(), reader: password(), jwt: password(), demo: password() },
    fresh: true,
    saveState: true,
  };
}

function launch(executable, args, logFile) {
  const log = fs.openSync(logFile, 'a');
  try {
    const process = spawn(executable, args, { windowsHide: true, stdio: ['ignore', log, log] });
    const exited = new Promise(resolve => {
      process.once('error', error => resolve({ error }));
      process.once('exit', code => resolve({ code }));
    });
    return { process, exited };
  } finally {
    fs.closeSync(log);
  }
}

function canonicalPath(value) {
  const resolved = fs.realpathSync(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

async function connectAdmin(password, directory, instance, signal) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const ended = await Promise.race([instance.exited, delay(250, null, { signal })]);
    if (ended) throw ended.error || new Error('MySQL exited on startup with code ' + ended.code);
    let connection;
    try {
      connection = await mysql.createConnection({
        host, port: dbPort, user: 'root', password, connectTimeout: 1000,
        multipleStatements: true, timezone: 'Z',
      });
      const [[row]] = await connection.query('SELECT @@datadir AS directory');
      if (canonicalPath(row.directory) === canonicalPath(directory)) return connection;
    } catch (error) {
      connection?.destroy();
      if (error.code === 'ECONNREFUSED' || error.code === 'ETIMEDOUT') continue;
      throw error;
    }
    connection.destroy();
    throw new Error('Port ' + dbPort + ' is serving a different MySQL data directory.');
  }
  throw new Error('MySQL did not become ready.');
}

async function seed(admin, state) {
  await admin.query("ALTER USER 'root'@'localhost' IDENTIFIED BY ?", [state.admin]);
  await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
  await admin.query('USE ??', [database]);
  await admin.query(fs.readFileSync(path.join(project, 'src', 'db', 'schema.sql'), 'utf8'));
  await admin.query("CREATE USER 'training_app'@'localhost' IDENTIFIED BY ?", [state.app]);
  await admin.query("CREATE USER 'training_reader'@'localhost' IDENTIFIED BY ?", [state.reader]);
  await admin.query("GRANT SELECT, INSERT, UPDATE ON ??.* TO 'training_app'@'localhost'", [database]);
  await admin.query("GRANT SELECT ON ??.* TO 'training_reader'@'localhost'", [database]);
  await admin.query("SET time_zone = '+00:00'");
  const hash = await bcrypt.hash(state.demo, 12);
  const ids = [];
  for (const [username, email, role] of accounts) {
    const [result] = await admin.execute(
      'INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)',
      [username, email, hash, role],
    );
    ids.push(result.insertId);
  }
  const inDays = days => new Date(Date.now() + days * 86_400_000);
  await admin.execute(
    'INSERT INTO events (title, description, capacity, organizer_id, start_time) VALUES (?, ?, ?, ?, ?)',
    ['接口测试工作坊', '从一条预约请求开始，观察活动只剩一个名额时的响应和状态变化。', 1, ids[0], inDays(7)],
  );
  const [event] = await admin.execute(
    'INSERT INTO events (title, description, capacity, organizer_id, start_time) VALUES (?, ?, ?, ?, ?)',
    ['周末志愿者说明会', '了解活动安排、签到流程和现场分工。', 12, ids[1], inDays(10)],
  );
  await admin.execute('INSERT INTO bookings (user_id, event_id) VALUES (?, ?)', [ids[3], event.insertId]);
}

function exportConnections(state) {
  const template = path.join(project, 'postman', 'local.postman_environment.json');
  const environment = JSON.parse(fs.readFileSync(template, 'utf8'));
  environment.id = '6bca6a34-4bd1-4ad1-aefb-bdc11ff40244';
  environment.name = 'Event Booking - 个人实训';
  const values = {
    baseUrl,
    organizerEmail: accounts[0][1],
    organizerPassword: state.demo,
    otherOrganizerEmail: accounts[1][1],
    otherOrganizerPassword: state.demo,
    userPassword: state.demo,
  };
  for (const entry of environment.values) entry.value = values[entry.key] ?? '';
  fs.writeFileSync(environmentFile, JSON.stringify(environment, null, 2) + '\n');
  const connection = { host, port: dbPort, database, user: reader, password: state.reader };
  fs.writeFileSync(path.join(runtime, 'mysql-connection.json'), JSON.stringify(connection, null, 2) + '\n');
}

async function main() {
  const bin = process.env.MYSQL_BIN || (process.platform === 'win32'
    ? 'C:/Program Files/MySQL/MySQL Server 8.0/bin'
    : '');
  const executable = path.join(bin, process.platform === 'win32' ? 'mysqld.exe' : 'mysqld');
  if (!bin || !fs.existsSync(executable)) throw new Error('Set MYSQL_BIN to your MySQL Server 8.0 bin directory.');

  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let app;
  let admin;
  let pool;
  let instance;
  let logDir;
  const server = http.createServer((request, response) => {
    if (app) return app(request, response);
    response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('实训环境正在启动，请稍候。');
  });
  try {
    await listen(server, apiPort);
    const portCheck = net.createServer();
    await listen(portCheck, dbPort);
    await close(portCheck);
    const { state, fresh, saveState } = loadState(process.argv.includes('--reset'));
    logDir = path.join(runtime, state.id);
    const dataDir = path.join(logDir, 'mysql-data');
    fs.mkdirSync(logDir, { recursive: true });
    const args = ['--no-defaults', '--basedir=' + path.dirname(bin), '--datadir=' + dataDir, '--console'];
    if (fresh) {
      const initialized = await launch(executable, [...args, '--initialize-insecure'], path.join(logDir, 'mysql-init.log')).exited;
      if (initialized.error || initialized.code !== 0) throw initialized.error || new Error('MySQL initialization failed.');
    }
    abort.signal.throwIfAborted();
    instance = launch(executable, [
      ...args, '--port=' + dbPort, '--bind-address=' + host, '--mysqlx=OFF',
      '--innodb-buffer-pool-size=64M', '--pid-file=' + path.join(logDir, 'mysql.pid'),
    ], path.join(logDir, 'mysql.log'));
    admin = await connectAdmin(fresh ? '' : state.admin, dataDir, instance, abort.signal);
    if (fresh) await seed(admin, state);

    Object.assign(process.env, {
      DB_HOST: host, DB_PORT: String(dbPort), DB_USER: appUser, DB_PASSWORD: state.app,
      DB_NAME: database, JWT_SECRET: state.jwt, JWT_EXPIRES_IN: '1h',
    });
    const api = require('../src/app');
    ({ pool } = require('../src/db/connection'));
    await pool.query('SELECT id FROM events LIMIT 1');
    abort.signal.throwIfAborted();
    exportConnections(state);
    if (saveState) {
      const temp = path.join(logDir, 'training-state.json');
      fs.writeFileSync(temp, JSON.stringify(state) + '\n');
      fs.renameSync(temp, stateFile);
    }
    app = express();
    app.disable('x-powered-by');
    app.use(express.static(path.join(project, 'public')));
    app.use(api);

    console.log('业务前端 ' + baseUrl + '/');
    console.log('Swagger ' + baseUrl + '/api/docs/');
    console.log('Postman .runtime/training/training.postman_environment.local.json');
    console.log('MySQL 查询连接 .runtime/training/mysql-connection.json');
    console.log('使用 Ctrl+C 停止。下次启动会继续使用本次数据。');
    const ended = await Promise.race([
      instance.exited,
      new Promise(resolve => abort.signal.addEventListener('abort', () => resolve(null), { once: true })),
    ]);
    if (ended) throw ended.error || new Error('MySQL stopped unexpectedly with code ' + ended.code);
  } catch (error) {
    if (!abort.signal.aborted) {
      const message = error.code === 'EADDRINUSE'
        ? 'Port ' + error.port + ' is already in use. The existing service was left running.'
        : error.message;
      console.error(message, logDir ? '\nLogs: ' + logDir : '');
      process.exitCode = 1;
    }
  } finally {
    await close(server);
    if (pool) await pool.end();
    if (admin) {
      try { await admin.query('SHUTDOWN'); } catch (error) {
        console.error('MySQL shutdown:', error.code);
        process.exitCode = 1;
      } finally { admin.destroy(); }
    }
    if (instance) {
      const ended = await Promise.race([instance.exited, delay(admin ? 8000 : 0, null, { ref: false })]);
      if (!ended) {
        instance.process.kill();
        await instance.exited;
      }
    }
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
