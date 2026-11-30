# Repository guidance

The project's name is Mongoose Studio. Do not refer to the project as "Studio" - the repository is named "studio" to maintain parity between the npm package name `@mongoosejs/studio` and the GitHub repository `mongoosejs/studio`.

The Mongoose connection passed to Mongoose Studio is owned by the host application.
Do not change connection-level settings, options, configuration, models, middleware, plugins, collection objects, or methods on the application connection to implement Studio behavior.
Apply Mongoose-Studio-specific behavior to individual operations whenever possible.
When isolation requires a derived connection, copy any Mongoose state that `useDb()` shares with its source before changing the derived connection.
Sandbox wrappers must remain confined to sandbox-owned models and collections.

# Frontend Guidelines

Conceptually, the frontend's job is to render the data and provide a user interface for accessing API calls.
The frontend should minimize transformations and renaming of data provided by the backend: default to displaying the raw data as-is.

## API Client

`src/client/api.js` exposes one wrapper function per backend action; every wrapper POSTs to `${baseUrl}/<endpoint>` and resolves with the response payload directly (`res.data`), not the axios response. The endpoint list lives in `src/endpoints.js`, which `build.js` generates from the files in `backend/actions/` — do not edit it by hand. Flat action files become flat wrappers like `api.addToCart`, while capitalized `Model/action.js` directories become namespaced wrappers like `api.quote.createQuote`, so adding an action file automatically makes its wrapper available on the next build.

## Vue User Input

Prefer explicit DOM event handlers such as `@change`, `@input`, and `@update:modelValue` over `watch` for reacting to user input. Use `watch` only when the behavior is truly derived from state changes that do not have a single clear DOM event source.

## Vue Templates

Prefer safe property access directly in HTML over computed properties or methods for simple display values. For example, use `{{ user?.name ?? '-' }}` instead of creating a `userName` computed property. Keep display behavior local unless the logic is reused or too complex to read inline.

Prefer using mustache interpolation (`{{ expr }}`) over `v-text` for rendering text values in Vue templates.

## Template vs JS logic

Template should own display logic, JS should own business logic including important state changes.
For example, JS should not have methods or computed properties that return different CSS classes - that can be handled with `v-if` or `:class` in the template logic.
But similarly, api calls and data updates should not live in templates, they should defer to the JS.
In other words, the JS is responsible for managing state transitions (except trivial ones like updating a single variable).
The HTML is responsible for rendering the state.

## Minimize fallback logic

If displaying a link to a vehicle's fleet, link to `vehicle.fleetId`, do NOT add fallbacks like `vehicle.fleetId || vehicle.fleet?._id || vehicle.fleetId?._id` unless the user explicitly asks, or unless there is an obvious need. The frontend is responsible for displaying the backend data as-is - if `fleetId` is not defined but `fleet` is then that is a bug. Each additional fallback adds complexity when debugging - make sure fallbacks are worthwhile.

This also applies to backend and configuration logic. Each fallback is additional complexity - make sure there is a clear and urgent need for a fallback, "just in case" fallbacks are not acceptable.

## Component Structure

Components are migrating from the Vue options API to the composition API. Write new components with the composition API.

A composition API component exports `props`, `emits`, `setup()`, and `template`. The template stays in a sibling `.html` file: `setup()` owns state and business logic, the HTML owns rendering.
This composition API setup is for ease of testing: state management and backend integration can be tested independently in plain JavaScript.
Render logic still needs a Vue app but can easily test any state.

- Keep state in a single `Vue.reactive({ ... })` object and return `...Vue.toRefs(state)` along with every function the template uses. State properties are listed once, and the template binds to them directly (`invoice`, `status`).
- **`initialize()` convention:** put mount-time loading in an `async function initialize()` returned from `setup()`. Do not call `onMounted()` or other lifecycle hooks in `setup()`, and do not define `mounted` on a composition API component. The component registration loop in `frontend/src/index.js` registers `mounted() { return this.initialize?.(); }` on components that export `setup()`, which runs `initialize()` on mount and returns its promise so errors reach the root `errorCaptured` handler. Components with nothing to load on mount do not return an `initialize()`.
- **`cleanup()` convention:** if a component needs teardown on unmount (removing `window`/`document` listeners, destroying chart instances, revoking object URLs), put it in a `function cleanup()` returned from `setup()`. The same loop registers `beforeUnmount() { this.cleanup?.(); }`. Do not call `onBeforeUnmount()` or `onUnmounted()` in `setup()`.
- Do not use `useRoute()` or `useRouter()`. `vue-router` is a CDN global (webpack `externals`) and cannot be required in Node tests. Pass route params in as props from the route's template, for example `<admin-invoice :invoiceId="$route.params.id">`.
- Use the `format` global helpers inline in templates instead of adding computed properties, for example `{{ prettyPrice(format.sumDollars(invoice.lineItems.map(lineItem => lineItem.total))) }}`.
- **Template refs end in `Ref`:** name every template ref with a `Ref` suffix and declare it in `state`, for example `ref="orderActionsButtonRef"` with `orderActionsButtonRef: null`, then use it as `orderActionsButtonRef` in the template or `state.orderActionsButtonRef` in `setup()`. Do not use `$refs`. A ref whose name matches another returned property overwrites it, and the suffix prevents that. Objects of per-row refs end in `Refs`, for example `:ref="el => quoteActionButtonRefs[quote._id] = el"`.

### Testing Composition API Components

Do not use a DOM (jsdom, happy-dom, `@vue/test-utils`). Frontend tests live in `test/frontend/`, start with `require('./setup')`, and run with `npm run test:frontend`. Component code uses `Vue` as a global (a CDN script in the browser), so set `global.Vue = require('vue')` before requiring the component. Split tests by what they check:

- Logic, in `test/frontend/<name>.test.js`: call `setup()` directly and wrap the result in Vue's `proxyRefs()` so tests read like the template, for example `const component = proxyRefs(adminInvoice.setup({ invoiceId }))` then `await component.initialize()`.
- Rendered output and event wiring, in `test/frontend/<name>.render.test.js`, using `test/frontend/render.js`. Both helpers render the real component as the root of an SSR app, with child components as plain tags, and return `component` (the `proxyRefs()`-wrapped `setup()` result) for reading and writing state:
  - `const { $ } = await render.renderHTML(adminOrder, { props: { orderId }, state: { order } })` renders HTML to query with `cheerio`.
  - `const { component, vnode } = await render.renderVNode(adminOrder, { props, state })` returns the VNode tree to navigate with the `test/frontend/vdom.js` helpers (`findOne`, `findAll`, `textContent`). Both find helpers take a predicate or a query object like `{ type: 'button', text: 'Save' }` or `{ type: 'input', props: { type: 'file' } }`; `findOne` throws if more than one VNode matches, so prefer it over `const [button] = vdom.findAll(...)` unless the test means the first of several matches. Assert on or call handlers like `vnode.props.onClick`, then assert on `component` state or stubbed `api` or `mothership` calls.
  - Pass emit listeners as props, for example `props: { productionOrder, onClose: sinon.stub() }`, and globals like `$router` with `globalProperties: { $router: { push: sinon.stub() } }`.
  - Call `render.renderHTML()` and `render.renderVNode()` directly in each test with that test's full `props` and `state`, and keep shared fixtures in `beforeEach`. A wrapper around a single render call (`renderHTML(state)`, `options(state)`) only replaces one statement, so it does not meet the helper rule below.
  - Rendering is a pure function of the `props` and `state` you pass in. Neither helper mounts, so `initialize()` never runs; pass the loaded state directly (for example `state: { quote, quoteForm, status: 'loaded' }`) and test `initialize()` in the logic tests.
- Set test state through the helpers' `state` option, or `Object.assign(component, overrides)` on a `proxyRefs()` result. Never spread overrides over the `setup()` result (`{ ...component.setup(), invoices }`): that replaces the ref instead of writing to `state`, so computeds and functions still see the old value.
- Stub at the `api` and `mothership` client layer (and browser globals like `window` and `document` when needed). Never stub or replace the component's own functions: the test should exercise the component's real code.
- Do not stub `console.warn` to hide Vue warnings; a warning means the test setup is wrong.
- You may put repetitive component setup in one helper per test class (rendering HTML vs rendering vdom) if it helps make tests meaningfully more concise by consolidating at least 3 statements with max 1 parameter. However the assertion step should always be inline in the test case.
- Minimize testing of trivial details like making sure static copy matches exactly. Tests should cover dynamic functionality.

## Component API Ownership

Components that present an async action must own the API request for that action. Do not emit an event to a parent solely so the parent can make the HTTP request. Emit events after the component finishes the request when the parent needs to close a modal, refresh a list, or update surrounding state.

## Async Buttons

For a button that triggers an async action, use the `<async-button>` component instead of tracking a `saveStatus`/`loading` flag by hand. It manages the in-progress state, disables itself while running, and shows a spinner. Do not add a component-level status property, a `try/finally` to reset it, or `.finally()` on the API call just to toggle a button label.

```html
<!-- ❌ Incorrect: hand-rolled status + disabled + label swap -->
<button :disabled="saveStatus === 'saving'" @click="save">
  <span v-if="saveStatus === 'saving'">Saving...</span>
  <span v-else>Save</span>
</button>

<!-- ✅ Correct -->
<async-button @click="save">Save</async-button>
```

The click handler is just an `async` method that does the work; let errors propagate to the global handler. Keep any real `:disabled` condition (e.g. invalid input) — `async-button` ORs it with its own in-progress state.

## Avoid trivial helpers

Minimize scattered helpers on the frontend - functions and computed properties carry real cognitive overhead and need to earn their existence.
Optimize for locality and terseness over abstraction.

For example, instead of:

```
computed: {
  displayName() {
    return `${user.firstName} ${user.lastName}`;
  }
}
```

and:

<div>{{ displayName }}</div>

Write:

<div>{{ user.firstName }} {{ user.lastName }}</div>

No single-expression helper functions or computed properties unless there's heavy repetition (25+ instances).
