'use strict';

const assert = require('assert');

require('./setup');
global.Vue = require('vue');
const render = require('./render');
const team = require('../../frontend/src/team/team');
const vdom = require('./vdom');

describe('team component rendering', function() {
  let workspace;
  let users;

  beforeEach(function() {
    users = [
      { _id: 'owner', name: 'Taylor Kim', email: 'taylor@acme.io' },
      { _id: 'admin', name: 'Jordan Lee', email: 'jordan@acme.io' }
    ];
    workspace = {
      _id: 'workspace',
      subscriptionTier: 'pro',
      members: [
        { userId: 'owner', roles: ['owner'] },
        { userId: 'admin', roles: ['admin'] }
      ]
    };
  });

  it('shows each member\'s role, with an actions menu for everyone but the owner', async function() {
    const { $ } = await render.renderHTML(team, { state: { workspace, users, invitations: [], status: 'loaded' } });

    assert.deepStrictEqual($('.team-members li .capitalize').map((i, el) => $(el).text().trim()).get(), ['owner', 'admin']);
    assert.strictEqual($('[aria-label="Actions for Taylor Kim"]').length, 0);
    assert.strictEqual($('[aria-label="Actions for Jordan Lee"]').length, 1);
  });

  it('opens a member\'s actions menu, and edits their role from it', async function() {
    const { component, vnode } = await render.renderVNode(team, { state: { workspace, users, invitations: [], status: 'loaded' } });

    vdom.findOne(vnode, v => v.props?.['aria-label'] === 'Actions for Jordan Lee').props.onClick();
    assert.strictEqual(component.openMenuUserId, 'admin');

    const { component: menuOpen, vnode: menuVNode } = await render.renderVNode(team, {
      state: { workspace, users, invitations: [], status: 'loaded', openMenuUserId: 'admin' }
    });
    vdom.findOne(menuVNode, { type: 'button', text: 'Edit role' }).props.onClick();
    assert.strictEqual(menuOpen.openMenuUserId, null);
    assert.deepStrictEqual(menuOpen.showEditModal, { user: users[1], role: 'admin', originalRole: 'admin' });
  });

  it('links to Stripe to subscribe when the workspace has no subscription', async function() {
    workspace.subscriptionTier = null;
    const { $ } = await render.renderHTML(team, { state: { workspace, users, invitations: [], status: 'loaded' } });

    assert.strictEqual($('a:contains("Subscribe with Stripe")').attr('href'), 'https://buy.stripe.com/3csaFg8XTdd0d6U7sy?client_reference_id=workspace');
    assert.strictEqual($('a:contains("Manage billing"), async-button:contains("Manage billing")').length, 0);
  });
});
