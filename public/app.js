'use strict';

const view = document.querySelector('#view');
const notice = document.querySelector('#notice');
const authDialog = document.querySelector('#auth-dialog');
const authForm = document.querySelector('#auth-form');
const authFeedback = document.querySelector('#auth-feedback');
const eventDialog = document.querySelector('#event-dialog');
const eventForm = document.querySelector('#event-form');
const eventFeedback = document.querySelector('#event-feedback');
const storageKey = 'event-booking-session';
const errorMessages = {
  INVALID_CREDENTIALS: '邮箱或密码不正确。',
  DUPLICATE: '这个用户名或邮箱已经注册。',
  INVALID_EMAIL: '请输入有效的邮箱地址。',
  INVALID_FIELD: '有输入项超出允许范围，请检查表单。',
  INVALID_CAPACITY: '容量必须是 1 到 100000 的整数。',
  INVALID_START_TIME: '请输入有效且晚于当前时间的开始时间。',
  TOKEN_EXPIRED: '登录已过期，请重新登录。',
  TOKEN_INVALID: '登录凭证已失效，请重新登录。',
  TOKEN_MISSING: '请先登录。',
  FORBIDDEN: '当前账号无权执行此操作。',
  NOT_EVENT_OWNER: '只有活动所属主办方可以执行此操作。',
  EVENT_NOT_FOUND: '没有找到该活动。',
  EVENT_FULL: '活动名额已满。',
  EVENT_CLOSED: '活动已经关闭。',
  EVENT_STARTED: '活动已经开始，停止接受预约。',
  ALREADY_BOOKED: '你已有这场活动的有效预约。',
  BOOKING_NOT_FOUND: '没有找到你的预约记录。',
  BOOKING_CANCELLED: '这条预约已经取消。',
  CAPACITY_BELOW_BOOKINGS: '容量不能低于当前有效预约人数。',
  INTERNAL_ERROR: '服务暂时无法完成请求，请稍后再试。',
};
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
let session = readSession();
let events = new Map();
let loadCount = 0;
let authMode = 'login';
let editingEvent = null;
let changingEvent = false;

function readSession() {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey));
    return value?.token && value.user?.id ? value : null;
  } catch {
    return null;
  }
}

function setSession(value) {
  session = value;
  if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
  else sessionStorage.removeItem(storageKey);
  updateAccount();
}

const isUser = () => session?.user.role === 'user';
const isOrganizer = () => session?.user.role === 'organizer';
const owns = event => isOrganizer() && event.organizer_id === session.user.id;

function escape(value) {
  const escaped = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, character => escaped[character]);
}

function textWithDate(value) {
  return `<time datetime="${escape(value)}">${escape(dateFormatter.format(new Date(value)))}</time>`;
}

function message(element, label, detail = '') {
  element.hidden = !label;
  element.classList.toggle('error', Boolean(detail));
  element.replaceChildren(document.createTextNode(label));
  if (detail) {
    const small = document.createElement('small');
    small.textContent = detail;
    element.append(small);
  }
}

function showError(error, element = notice) {
  if (error.status === 401 && error.secured) {
    setSession(null);
    if (!eventsView()) window.location.hash = 'events';
    else loadView();
  }
  const label = errorMessages[error.code] || error.message;
  const detail = error.status ? `HTTP ${error.status}${error.code ? ' · ' + error.code : ''}` : '操作未完成';
  message(element, label, detail);
}

async function api(path, { method = 'GET', body, secured = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (secured && session) headers.Authorization = 'Bearer ' + session.token;
  let response;
  try {
    response = await fetch('/api' + path, { method, headers, body: JSON.stringify(body) });
  } catch {
    throw new Error('无法连接本地 API，请确认实训服务已启动。');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(payload?.error?.message || '请求失败，请稍后再试。'), {
      status: response.status, code: payload?.error?.code, secured,
    });
  }
  if (!payload) throw new Error('服务未返回预期的 JSON 数据。');
  return payload;
}

function updateAccount() {
  document.querySelector('[data-nav="mine"]').hidden = !isUser();
  document.querySelector('[data-nav="organizer"]').hidden = !isOrganizer();
  document.querySelector('.account [data-action="login"]').hidden = Boolean(session);
  document.querySelector('.account [data-action="register"]').hidden = Boolean(session);
  document.querySelector('.account [data-action="logout"]').hidden = !session;
  const identity = document.querySelector('#identity');
  identity.hidden = !session;
  identity.textContent = session ? `${session.user.username} · ${isUser() ? '普通用户' : '主办方'}` : '';
}

function route() {
  return (window.location.hash.slice(1) || 'events').split('/');
}

function eventsView() {
  return ['events', 'event'].includes(route()[0]);
}

function badge(label, positive = false) {
  return `<span class="badge${positive ? ' positive' : ''}">${escape(label)}</span>`;
}

function eventStatus(event) {
  return event.status === 'CLOSED' ? badge('已关闭') : badge('开放中', true);
}

function bookingStatus(booking) {
  return booking.status === 'ACTIVE' ? badge('预约有效', true) : badge('已取消');
}

const places = event => Math.max(0, event.capacity - event.active_bookings);

function facts(event) {
  return `<dl class="facts">
    <div><dt>容量</dt><dd>${escape(event.capacity)}</dd></div>
    <div><dt>有效预约</dt><dd>${escape(event.active_bookings)}</dd></div>
    <div><dt>剩余名额</dt><dd>${places(event)}</dd></div>
  </dl>`;
}

function action(label, name, id, css = '') {
  return `<button type="button" class="${css}" data-action="${name}" data-id="${escape(id)}">${label}</button>`;
}

function organizerActions(event) {
  return `<a class="button" href="#roster/${escape(event.id)}">预约名单</a>
    ${event.status === 'OPEN'
      ? action('修改活动', 'edit', event.id) + action('关闭活动', 'close-event', event.id, 'danger')
      : ''}`;
}

function eventCard(event, management = false) {
  const id = escape(event.id);
  return `<article class="card">
    <div class="card-top">
      <div>
        <h2><a href="#event/${id}">${escape(event.title)}</a></h2>
        <p class="date">${textWithDate(event.start_time)}</p>
      </div>
      ${eventStatus(event)}
    </div>
    ${event.description ? `<p class="description excerpt">${escape(event.description)}</p>` : ''}
    ${facts(event)}
    <div class="card-actions">
      <a class="button" href="#event/${id}">查看详情</a>
      ${management ? organizerActions(event) : ''}
    </div>
  </article>`;
}

function heading(title, subtitle = '', actions = '') {
  return `<div class="heading">
    <div><h1>${escape(title)}</h1>${subtitle ? `<p class="muted">${escape(subtitle)}</p>` : ''}</div>
    ${actions}
  </div>`;
}

function eventList(items, management) {
  const title = management ? '主办方工作台' : '活动列表';
  const subtitle = management ? '管理你创建的活动并查看预约名单。' : '开始时间按本机时区显示。';
  return heading(title, subtitle, management ? action('创建活动', 'create', '', 'primary') : '')
    + (items.length ? `<div class="grid">${items.map(event => eventCard(event, management)).join('')}</div>`
      : `<p class="empty">${management ? '你还没有创建活动。' : '当前没有活动。'}</p>`);
}

function availability(event) {
  if (event.status === 'CLOSED') return '活动已关闭，停止接受预约。';
  if (new Date(event.start_time).getTime() <= Date.now()) return '活动已开始，停止接受预约。';
  return places(event) === 0 ? '当前没有剩余名额。' : '';
}

function bookingActions(event, booking) {
  const unavailable = availability(event);
  if (booking?.status === 'ACTIVE') return bookingStatus(booking) + action('取消预约', 'cancel', event.id, 'danger');
  if (unavailable) return (booking ? bookingStatus(booking) : '') + `<span class="muted">${unavailable}</span>`;
  if (isUser()) return (booking ? bookingStatus(booking) : '')
    + action(booking ? '重新预约' : '预约活动', 'book', event.id, 'primary');
  if (!session) return action('登录后预约', 'login', '', 'primary');
  return '';
}

function detailView(event, bookings) {
  const booking = bookings.find(item => item.event_id === event.id);
  const actions = owns(event) ? organizerActions(event) : bookingActions(event, booking);
  return `<a class="back" href="#events">返回活动列表</a>
    <article class="pane detail">
      <div class="card-top"><h1>${escape(event.title)}</h1>${eventStatus(event)}</div>
      <p class="date">开始时间 ${textWithDate(event.start_time)}</p>
      ${event.description ? `<p class="description">${escape(event.description)}</p>` : ''}
      ${facts(event)}
      ${actions ? `<div class="detail-actions">${actions}</div>` : ''}
    </article>`;
}

function bookingTable(bookings, roster) {
  if (!bookings.length) return `<p class="empty">${roster ? '该活动还没有预约。' : '你还没有预约记录。'}${roster ? '' : ' <a href="#events">查看活动</a>'}</p>`;
  const rows = bookings.map(booking => `<tr>
    <td>${escape(booking.id)}</td>
    <td>${roster ? escape(booking.username) : `<a href="#event/${escape(booking.event_id)}">${escape(booking.title)}</a>`}</td>
    <td>${bookingStatus(booking)}</td>
    <td>${textWithDate(booking.updated_at)}</td>
    ${roster ? '' : `<td>${booking.status === 'ACTIVE' ? action('取消预约', 'cancel', booking.event_id, 'danger')
      : `<a href="#event/${escape(booking.event_id)}">查看活动</a>`}</td>`}
  </tr>`);
  return `<div class="table-wrap"><table aria-label="${roster ? '活动预约名单' : '我的预约'}">
    <thead><tr><th scope="col">预约 ID</th><th scope="col">${roster ? '用户' : '活动'}</th>
    <th scope="col">状态</th><th scope="col">更新时间</th>${roster ? '' : '<th scope="col">操作</th>'}</tr></thead>
    <tbody>${rows.join('')}</tbody>
  </table></div>`;
}

async function content(page, id) {
  switch (page) {
    case 'events': {
      const data = await api('/events');
      return { html: eventList(data.events, false), records: data.events };
    }
    case 'organizer': {
      if (!isOrganizer()) return { html: '<p class="empty">请使用主办方账号登录后查看工作台。</p>' };
      const data = await api('/events');
      const ownEvents = data.events.filter(owns);
      return { html: eventList(ownEvents, true), records: ownEvents };
    }
    case 'event': {
      if (!id) return { html: '<p class="empty">缺少活动 ID。<a href="#events">返回活动列表</a></p>' };
      const [event, data] = await Promise.all([
        api('/events/' + encodeURIComponent(id || '')),
        isUser() ? api('/bookings/me', { secured: true }) : { bookings: [] },
      ]);
      return { html: detailView(event, data.bookings), records: [event] };
    }
    case 'mine': {
      if (!isUser()) return { html: '<p class="empty">请使用普通用户账号登录后查看预约。</p>' };
      const data = await api('/bookings/me', { secured: true });
      return { html: heading('我的预约') + bookingTable(data.bookings, false) };
    }
    case 'roster': {
      if (!isOrganizer()) return { html: '<p class="empty">请使用主办方账号登录后查看预约名单。</p>' };
      if (!id) return { html: '<p class="empty">缺少活动 ID。<a href="#organizer">返回主办方工作台</a></p>' };
      const path = '/events/' + encodeURIComponent(id || '');
      const [event, data] = await Promise.all([
        api(path), api(path + '/bookings', { secured: true }),
      ]);
      return {
        html: '<a class="back" href="#organizer">返回主办方工作台</a>'
          + heading('预约名单', event.title) + bookingTable(data.bookings, true),
        records: [event],
      };
    }
    default:
      return { html: '<p class="empty">未找到页面。<a href="#events">返回活动列表</a></p>' };
  }
}

async function loadView() {
  const generation = ++loadCount;
  const [page, id] = route();
  document.querySelectorAll('[data-nav]').forEach(anchor => {
    const section = page === 'event' ? 'events' : page === 'roster' ? 'organizer' : page;
    if (anchor.dataset.nav === section) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  });
  view.innerHTML = '<p class="empty">正在加载…</p>';
  try {
    const { html, records = [] } = await content(page, id);
    if (generation !== loadCount) return;
    events = new Map(records.map(event => [event.id, event]));
    view.innerHTML = html;
  } catch (error) {
    if (generation !== loadCount) return;
    view.innerHTML = '<p class="empty">加载失败。 <button type="button" data-action="refresh">重试</button> <a href="#events">返回活动列表</a></p>';
    showError(error);
  }
}

function openAuth(mode, email = '') {
  authMode = mode;
  const registering = mode === 'register';
  authForm.reset();
  authForm.elements.email.value = email;
  authForm.elements.username.required = registering;
  authForm.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
  document.querySelector('#username-field').hidden = !registering;
  document.querySelector('#auth-title').textContent = registering ? '注册普通用户' : '登录';
  document.querySelector('#auth-submit').textContent = registering ? '注册' : '登录';
  const toggle = document.querySelector('#auth-switch');
  toggle.textContent = registering ? '已有账号，去登录' : '注册普通用户';
  toggle.dataset.action = registering ? 'login' : 'register';
  message(authFeedback, '');
  if (!authDialog.open) authDialog.showModal();
  (registering ? authForm.elements.username : authForm.elements.email).focus();
}

function localDate(instant) {
  const time = new Date(instant);
  const offset = time.getTimezoneOffset() * 60_000;
  return new Date(time.getTime() - offset).toISOString().slice(0, 19);
}

function openEventForm(event) {
  editingEvent = event || null;
  eventForm.reset();
  eventForm.elements.title.value = event?.title || '';
  eventForm.elements.description.value = event?.description || '';
  eventForm.elements.capacity.value = event?.capacity ?? 1;
  eventForm.elements.start_time.value = localDate(event?.start_time || Date.now() + 86_400_000);
  document.querySelector('#event-dialog-title').textContent = event ? '修改活动' : '创建活动';
  message(eventFeedback, '');
  eventDialog.showModal();
}

async function submit(form, feedback, task) {
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  message(feedback, '');
  try { await task(); }
  catch (error) { showError(error, feedback); }
  finally { button.disabled = false; }
}

authForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(authForm));
  const registering = authMode === 'register';
  submit(authForm, authFeedback, async () => {
    if (registering) {
      await api('/auth/register', { method: 'POST', body: fields });
      openAuth('login', fields.email);
      message(authFeedback, '注册成功，请用新账号登录。');
      return;
    }
    const result = await api('/auth/login', {
      method: 'POST', body: { email: fields.email, password: fields.password },
    });
    setSession(result);
    authDialog.close();
    authForm.reset();
    message(notice, '登录成功。');
    await loadView();
  });
});

eventForm.addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(eventForm));
  const previous = editingEvent;
  submit(eventForm, eventFeedback, async () => {
    const start = new Date(data.start_time);
    if (Number.isNaN(start.getTime())) throw new Error(errorMessages.INVALID_START_TIME);
    const unchangedTime = previous && localDate(start) === localDate(previous.start_time);
    const body = {
      title: data.title, description: data.description, capacity: Number(data.capacity),
      start_time: unchangedTime ? previous.start_time : start.toISOString(),
    };
    const result = await api(previous ? '/events/' + previous.id : '/events', {
      method: previous ? 'PUT' : 'POST', body, secured: true,
    });
    eventDialog.close();
    message(notice, previous ? '活动已更新。' : '活动已创建。');
    if (previous) await loadView();
    else window.location.hash = 'event/' + result.id;
  });
});

async function changeEvent(name, id, button) {
  if (changingEvent) return;
  if (name === 'close-event' && !window.confirm('关闭后该活动停止接受预约，也不能再修改。确定关闭？')) return;
  changingEvent = true;
  button.disabled = true;
  const path = '/events/' + encodeURIComponent(id);
  try {
    if (name === 'close-event') {
      await api(path + '/close', { method: 'PATCH', body: {}, secured: true });
      message(notice, '活动已关闭。已有预约仍可取消。');
    } else if (name === 'cancel') {
      await api(path + '/book', { method: 'DELETE', secured: true });
      message(notice, '预约已取消，名额已释放。');
    } else {
      const booking = await api(path + '/book', { method: 'POST', body: {}, secured: true });
      message(notice, booking.rebooked ? '重新预约成功。' : '预约成功。');
    }
    await loadView();
  } catch (error) {
    showError(error);
    if (error.status === 409) await loadView();
  } finally {
    button.disabled = false;
    changingEvent = false;
  }
}

document.addEventListener('click', event => {
  const element = event.target.closest('[data-action]');
  if (!element) {
    if (event.target.closest('a[href^="#"]')) message(notice, '');
    return;
  }
  const { action: name, id } = element.dataset;
  switch (name) {
    case 'register':
    case 'login':
      openAuth(name, authDialog.open ? authForm.elements.email.value : '');
      break;
    case 'dismiss':
      element.closest('dialog').close();
      break;
    case 'logout':
      setSession(null);
      message(notice, '已退出登录。');
      if (eventsView()) loadView();
      else window.location.hash = 'events';
      break;
    case 'create':
      openEventForm();
      break;
    case 'edit':
      openEventForm(events.get(id));
      break;
    case 'refresh':
      message(notice, '');
      loadView();
      break;
    case 'book':
    case 'cancel':
    case 'close-event':
      changeEvent(name, id, element);
      break;
  }
});

window.addEventListener('hashchange', loadView);
updateAccount();
loadView();
