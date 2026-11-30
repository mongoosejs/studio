'use strict';

const Vue = require('vue');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
const arrayUtils = require('../../frontend/src/array-utils');
const format = require('../../frontend/src/format');
const { renderToString } = require('vue/server-renderer');

// Helpers for render tests of composition API components. Both render the real component
// as the root of an SSR app, so `$emit`, `format`, and template refs work like in the browser,
// and child components render as plain tags so tests only cover the component under test.
// Rendering is a pure function of the props and state passed in: nothing is mounted, so
// `initialize()` never runs. Test `initialize()` in the logic tests instead.
//
// - `props` become the root component's props, including `on<Event>` listeners for emits.
// - `state` is assigned through the refs returned from `setup()`, so computeds and functions
//   that read the component's internal state see it.
// - `globalProperties` adds globals like `$router`. `format` and `arrayUtils` are always
//   available, like in frontend/src/index.js.
//
// Both return `component`, the `setup()` result wrapped in `Vue.proxyRefs()`, so tests can
// read and write state the same way the template does.

// Child component tags: hyphenated tags plus the components registered without a hyphen.
// frontend/src/index.js registers each frontend/src/<name>/<name>.js as `<name>`.
const srcDir = path.join(__dirname, '..', '..', 'frontend', 'src');
const unhyphenatedComponents = fs.readdirSync(srcDir).filter(name => !name.includes('-') && fs.existsSync(path.join(srcDir, name, `${name}.js`)));
const isChildComponentTag = tag => tag.includes('-') || unhyphenatedComponents.includes(tag);

// Renders a child component as a plain element with the same tag name, attributes, and slots.
const createStub = tag => ({
  inheritAttrs: false,
  setup: (props, { attrs, slots }) => () => Vue.h(tag, attrs, Object.values(slots).flatMap(slot => slot()))
});

function createApp(component, options) {
  const result = {};
  const app = Vue.createSSRApp({
    ...component,
    setup(props, context) {
      result.component = Object.assign(Vue.proxyRefs(component.setup?.(props, context) ?? {}), options.state);
      return result.component;
    }
  }, options.props);
  Object.assign(app.config.globalProperties, { format, arrayUtils }, options.globalProperties);
  return { app, result };
}

// Renders the component to HTML and returns a cheerio `$` for querying it.
exports.renderHTML = async function renderHTML(component, options = {}) {
  const { app, result } = createApp(component, options);
  const tags = new Set([...component.template.matchAll(/<([a-z][a-z0-9-]*)/g)].map(match => match[1]).filter(isChildComponentTag));
  for (const tag of tags) {
    app.component(tag, createStub(tag));
  }
  const $ = cheerio.load(await renderToString(app));
  return { $, component: result.component };
};

// Renders the component's VNode tree without rendering children, for asserting on props and
// calling event handlers like `vnode.props.onClick`. Navigate it with the test/frontend/vdom.js helpers.
exports.renderVNode = async function renderVNode(component, options = {}) {
  // Child components compile as custom elements here, and `v-slot` is only valid on components,
  // so named slots like `<template v-slot:body>` or `<template #body>` become
  // `<template data-slot="body">`: their content stays in the tree as plain children.
  const template = component.template.replace(/<template(\s+)(?:v-slot:|#)([\w-]+)(?=[\s>])/g, '<template$1data-slot="$2"');
  const compiled = Vue.compile(template, { hoistStatic: false, isCustomElement: isChildComponentTag });
  let vnode = null;
  const render = function render(...args) {
    vnode = compiled.apply(this, args);
    return null;
  };
  // Vue.compile() marks its output as runtime-compiled so Vue renders it with a `with`-compatible proxy.
  render._rc = compiled._rc;
  const { app, result } = createApp({ ...component, render }, options);
  await renderToString(app);
  return { component: result.component, vnode };
};
