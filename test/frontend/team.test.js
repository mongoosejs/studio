'use strict';

const assert = require('assert');
const sinon = require('sinon');

require('./setup');
global.Vue = require('vue');
const { proxyRefs } = require('vue');
const mothership = require('../../frontend/src/mothership');
const team = require('../../frontend/src/team/team');

describe('team component', function() {
  let workspace;
  let users;
  let invitations;
  let originalDocument;

  beforeEach(function() {
    users = [
      { _id: 'owner', name: 'Taylor Kim' },
      { _id: 'admin', name: 'Jordan Lee' },
      { _id: 'pending', name: 'Riley Chen' }
    ];
    workspace = {
      _id: 'workspace',
      subscriptionTier: 'pro',
      members: [
        { userId: 'owner', roles: ['owner'] },
        { userId: 'admin', roles: ['admin'] },
        { userId: 'pending', roles: [] }
      ]
    };
    invitations = [{ _id: 'invitation', email: 'avery@acme.io', roles: ['member'] }];

    originalDocument = global.document;
    global.document = { addEventListener: sinon.stub(), removeEventListener: sinon.stub() };
    sinon.stub(mothership, 'getWorkspaceTeam').resolves({ workspace, users, invitations });
  });

  afterEach(function() {
    sinon.restore();
    global.document = originalDocument;
  });

  it('loads the workspace team on initialize', async function() {
    const component = proxyRefs(team.setup());
    assert.strictEqual(component.status, 'loading');

    await component.initialize();

    assert.strictEqual(component.status, 'loaded');
    assert.deepStrictEqual(component.workspace, workspace);
    assert.deepStrictEqual(component.users, users);
    assert.deepStrictEqual(component.invitations, invitations);
  });

  it('closes the open actions menu on clicks outside it, and stops listening on cleanup', async function() {
    const component = proxyRefs(team.setup());
    await component.initialize();
    const [, onClick] = global.document.addEventListener.getCall(0).args;
    const menuButton = {};
    component.actionsMenuRefs.admin = { contains: target => target === menuButton };
    component.openMenuUserId = 'admin';

    onClick({ target: menuButton });
    assert.strictEqual(component.openMenuUserId, 'admin');

    onClick({ target: {} });
    assert.strictEqual(component.openMenuUserId, null);

    component.cleanup();
    assert.ok(global.document.removeEventListener.calledWith('click', onClick));
  });

  it('opens the edit modal with the member\'s current role, but not for owners', async function() {
    const component = proxyRefs(team.setup());
    await component.initialize();

    component.openEditModal(users[0]);
    assert.strictEqual(component.showEditModal, null);

    component.openEditModal(users[1]);
    assert.deepStrictEqual(component.showEditModal, { user: users[1], role: 'admin', originalRole: 'admin' });
  });

  it('defaults members without a role to "member", or "dashboards" without a subscription', async function() {
    const component = proxyRefs(team.setup());
    await component.initialize();

    component.openEditModal(users[2]);
    assert.deepStrictEqual(component.showEditModal, { user: users[2], role: 'member', originalRole: null });

    component.workspace.subscriptionTier = null;
    component.openEditModal(users[2]);
    assert.deepStrictEqual(component.showEditModal, { user: users[2], role: 'dashboards', originalRole: null });
  });

  it('saves a changed role and closes the edit modal', async function() {
    const updatedWorkspace = { ...workspace, members: [{ userId: 'admin', roles: ['readonly'] }] };
    sinon.stub(mothership, 'updateWorkspaceMember').resolves({ workspace: updatedWorkspace, users });
    const component = proxyRefs(team.setup());
    await component.initialize();
    component.openEditModal(users[1]);
    component.showEditModal.role = 'readonly';

    await component.updateWorkspaceMember();

    assert.ok(mothership.updateWorkspaceMember.calledOnceWith({ userId: 'admin', roles: ['readonly'] }));
    assert.deepStrictEqual(component.workspace, updatedWorkspace);
    assert.strictEqual(component.showEditModal, null);
  });

  it('closes the edit modal without saving when the role is unchanged', async function() {
    sinon.stub(mothership, 'updateWorkspaceMember');
    const component = proxyRefs(team.setup());
    await component.initialize();
    component.openEditModal(users[1]);

    await component.updateWorkspaceMember();

    assert.ok(mothership.updateWorkspaceMember.notCalled);
    assert.strictEqual(component.showEditModal, null);
  });

  it('removes a member from the workspace', async function() {
    const remainingUsers = [users[0]];
    sinon.stub(mothership, 'removeFromWorkspace').resolves({ workspace, users: remainingUsers });
    const component = proxyRefs(team.setup());
    await component.initialize();
    component.showRemoveModal = users[1];

    await component.removeFromWorkspace();

    assert.ok(mothership.removeFromWorkspace.calledOnceWith({ userId: 'admin' }));
    assert.deepStrictEqual(component.users, remainingUsers);
    assert.strictEqual(component.showRemoveModal, null);
  });

  it('only allows the "dashboards" role, or a member\'s current role, without a subscription', async function() {
    const component = proxyRefs(team.setup());
    await component.initialize();
    assert.strictEqual(component.disableRoleOption('admin'), false);

    component.workspace.subscriptionTier = null;
    component.openEditModal(users[1]);
    assert.strictEqual(component.disableRoleOption('dashboards'), false);
    assert.strictEqual(component.disableRoleOption('admin'), false);
    assert.strictEqual(component.disableRoleOption('member'), true);
  });
});
