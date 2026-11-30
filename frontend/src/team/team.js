'use strict';

const mothership = require('../mothership');
const template = require('./team.html');

module.exports = {
  props: [],
  emits: [],
  template,
  setup() {
    const state = Vue.reactive({
      workspace: null,
      users: null,
      invitations: null,
      status: 'loading',
      showNewInvitationModal: false,
      showRemoveModal: null,
      showEditModal: null,
      openMenuUserId: null,
      // Each member's actions menu container, keyed by user _id
      actionsMenuRefs: {}
    });

    async function initialize() {
      window.pageState = state;
      document.addEventListener('click', closeActionsMenuOnOutsideClick);

      const { workspace, users, invitations } = await mothership.getWorkspaceTeam();
      state.workspace = workspace;
      state.users = users;
      state.invitations = invitations;
      state.status = 'loaded';
    }

    function cleanup() {
      document.removeEventListener('click', closeActionsMenuOnOutsideClick);
    }

    function closeActionsMenuOnOutsideClick(event) {
      if (state.openMenuUserId != null && !state.actionsMenuRefs[state.openMenuUserId]?.contains(event.target)) {
        state.openMenuUserId = null;
      }
    }

    function getRolesForUser(user) {
      return state.workspace.members.find(member => member.userId === user._id)?.roles ?? [];
    }

    function openEditModal(user) {
      const roles = getRolesForUser(user);
      if (roles.includes('owner')) {
        return;
      }

      const currentRole = roles[0] ?? null;
      state.showEditModal = {
        user,
        role: currentRole ?? (state.workspace?.subscriptionTier ? 'member' : 'dashboards'),
        originalRole: currentRole
      };
    }

    async function updateWorkspaceMember() {
      if (state.showEditModal.role === state.showEditModal.originalRole) {
        state.showEditModal = null;
        return;
      }

      const { workspace, users } = await mothership.updateWorkspaceMember({
        userId: state.showEditModal.user._id,
        roles: [state.showEditModal.role]
      });

      state.workspace = workspace;
      state.users = users;
      state.showEditModal = null;
    }

    async function removeFromWorkspace() {
      const { workspace, users } = await mothership.removeFromWorkspace({ userId: state.showRemoveModal._id });
      state.workspace = workspace;
      state.users = users;
      state.showRemoveModal = null;
    }

    async function getWorkspaceCustomerPortalLink() {
      const { url } = await mothership.getWorkspaceCustomerPortalLink();
      window.open(url, '_self');
    }

    function disableRoleOption(option) {
      if (state.workspace?.subscriptionTier) {
        return false;
      }

      if (state.showEditModal?.originalRole === option) {
        return false;
      }

      return option !== 'dashboards';
    }

    return {
      ...Vue.toRefs(state),
      initialize,
      cleanup,
      getRolesForUser,
      openEditModal,
      updateWorkspaceMember,
      removeFromWorkspace,
      getWorkspaceCustomerPortalLink,
      disableRoleOption
    };
  }
};
