'use strict';

/**
 * Input checks for a member's own to-do items and reminders (pages/api/todos, pages/api/reminders).
 * Penetration test 2026-12-18, F-07: these routes stored whatever JSON they were sent (objects as
 * titles, unbounded text, operator-like metadata keys) and answered a malformed id with a 500.
 * The values allowed are the ones the TodoItem and Reminder types already declare.
 */

const LIMITS = Object.freeze({ title: 200, description: 2000, relatedId: 64, metadataBytes: 2000 });
const TODO_STATUS = Object.freeze(['pending', 'completed']);
const PRIORITY = Object.freeze(['low', 'medium', 'high']);
const TODO_RELATED = Object.freeze(['task', 'live_class', 'reminder', 'consultation']);
const REMINDER_TYPE = Object.freeze(['live_class', 'task_deadline', 'consultation', 'custom']);

const isObjectIdString = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const refuse = (error, field) => ({ ok: false, status: 400, error, field });

function plainMetadata(value) {
  if (value === undefined || value === null) return { ok: true, value: {} };
  if (typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return refuse('metadata must be an object.', 'metadata');
  let json;
  try { json = JSON.stringify(value); } catch { return refuse('metadata must be plain data.', 'metadata'); }
  if (json.length > LIMITS.metadataBytes) return refuse(`metadata must be under ${LIMITS.metadataBytes} characters.`, 'metadata');
  const badKey = (obj) => Object.keys(obj).some((k) => k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || (obj[k] && typeof obj[k] === 'object' && badKey(obj[k])));
  if (badKey(value)) return refuse('metadata keys may not start with $ or contain a dot.', 'metadata');
  return { ok: true, value: JSON.parse(json) };
}

function text(value, max, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') return required ? refuse(`${field} is required`, field) : { ok: true, value: undefined };
  if (typeof value !== 'string') return refuse(`${field} must be text.`, field);
  const trimmed = value.trim();
  if (required && !trimmed) return refuse(`${field} is required`, field);
  if (trimmed.length > max) return refuse(`${field} must be at most ${max} characters.`, field);
  return { ok: true, value: trimmed };
}

function oneOf(value, list, field) {
  if (value === undefined || value === null || value === '') return { ok: true, value: undefined };
  return typeof value === 'string' && list.includes(value) ? { ok: true, value } : refuse(`${field} must be one of: ${list.join(', ')}.`, field);
}

function date(value, field, { required = false } = {}) {
  if (value === undefined || value === null || value === '') return required ? refuse(`${field} is required`, field) : { ok: true, value: value === null ? null : undefined };
  if (typeof value !== 'string' && typeof value !== 'number') return refuse(`${field} must be a date.`, field);
  const d = new Date(value);
  return isNaN(d.getTime()) ? refuse(`Invalid ${field} date`, field) : { ok: true, value: d };
}

/** Checks the fields present in `body`; `partial` allows any subset (updates). */
function checkFields(body, specs) {
  const src = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const out = {};
  for (const [field, check] of Object.entries(specs)) {
    if (!(field in src) && !check.required) continue;
    const r = check.fn(src[field]);
    if (!r.ok) return r;
    if (r.value !== undefined) out[field] = r.value;
    else if (src[field] === null || src[field] === '') out[field] = null;
  }
  return { ok: true, value: out };
}

function checkTodo(body, { partial = false } = {}) {
  return checkFields(body, {
    title: { required: !partial, fn: (v) => text(v, LIMITS.title, 'Title', { required: true }) },
    description: { fn: (v) => text(v, LIMITS.description, 'Description') },
    status: { fn: (v) => oneOf(v, TODO_STATUS, 'status') },
    priority: { fn: (v) => oneOf(v, PRIORITY, 'priority') },
    relatedType: { fn: (v) => oneOf(v, TODO_RELATED, 'relatedType') },
    relatedId: { fn: (v) => text(v, LIMITS.relatedId, 'relatedId') },
    dueDate: { fn: (v) => date(v, 'dueDate') },
    metadata: { fn: plainMetadata },
  });
}

function checkReminder(body, { partial = false } = {}) {
  return checkFields(body, {
    type: { required: !partial, fn: (v) => (v === undefined ? refuse('Missing required fields: type, title, scheduledAt', 'type') : oneOf(v, REMINDER_TYPE, 'type')) },
    title: { required: !partial, fn: (v) => text(v, LIMITS.title, 'Title', { required: true }) },
    description: { fn: (v) => text(v, LIMITS.description, 'Description') },
    scheduledAt: { required: !partial, fn: (v) => date(v, 'scheduledAt', { required: true }) },
    relatedId: { fn: (v) => text(v, LIMITS.relatedId, 'relatedId') },
    completed: { fn: (v) => (v === undefined || typeof v === 'boolean' ? { ok: true, value: v } : refuse('completed must be true or false.', 'completed')) },
    metadata: { fn: plainMetadata },
  });
}

module.exports = { LIMITS, isObjectIdString, plainMetadata, checkTodo, checkReminder };
