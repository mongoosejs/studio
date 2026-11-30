'use strict';

const { Comment } = require('vue');
const assert = require('assert');

// Helpers for navigating the VNode tree returned by `render.renderVNode()`.
//
// A query is either a predicate function or an object that matches the VNode's `type`,
// its trimmed `textContent()` as `text`, and a subset of its `props`, for example
// `{ type: 'button', text: 'Save' }` or `{ type: 'input', props: { type: 'file' } }`.

function matches(vnode, query) {
  if (typeof query === 'function') {
    return query(vnode);
  }
  return (query.type === undefined || vnode.type === query.type) &&
    (query.text === undefined || textContent(vnode).trim() === query.text) &&
    Object.entries(query.props ?? {}).every(([key, value]) => vnode.props?.[key] === value);
}

function findAll(vnode, query) {
  const children = Array.isArray(vnode.children) ? vnode.children : [];
  return [vnode].filter(v => matches(v, query)).concat(children.flatMap(child => findAll(child, query)));
}

// Returns the one VNode matching `query`, or undefined if none match. Throws if more than one matches.
function findOne(vnode, query) {
  const results = findAll(vnode, query);
  assert.ok(results.length <= 1, `Expected at most one VNode matching ${typeof query === 'function' ? query : JSON.stringify(query)}, found ${results.length}`);
  return results[0];
}

function textContent(vnode) {
  if (vnode.type === Comment) {
    return '';
  }
  return Array.isArray(vnode.children) ? vnode.children.map(textContent).join('') : vnode.children ?? '';
}

module.exports = { findAll, findOne, textContent };
