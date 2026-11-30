'use strict';

const mothership = require('../mothership');
const template = require('./team.html');

// What each role can do, matching the access rules in routes.js and backend/authorize.js,
// plus the Tailwind classes for its pill.
const roleInfo = {
  owner: {
    label: 'Owner',
    description: 'Full access, including billing',
    classes: 'bg-rose-50 text-rose-800 ring-rose-600/20 dark:bg-rose-500/15 dark:text-rose-200 dark:ring-rose-400/30'
  },
  admin: {
    label: 'Admin',
    description: 'Manage data and the team',
    classes: 'bg-sky-50 text-sky-800 ring-sky-600/20 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-400/30'
  },
  member: {
    label: 'Member',
    description: 'Read and edit data, run scripts',
    classes: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30'
  },
  readonly: {
    label: 'Read-only',
    description: 'Browse and query data',
    classes: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-500/20 dark:text-zinc-200 dark:ring-zinc-400/30'
  },
  dashboards: {
    label: 'Dashboards only',
    description: 'View shared dashboards',
    classes: 'bg-violet-50 text-violet-800 ring-violet-600/20 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-400/30'
  }
};

module.exports = app => app.component('team', {
  template,
  data: () => ({
    workspace: null,
    users: null,
    invitations: null,
    showNewInvitationModal: false,
    showRemoveModal: null,
    showEditModal: null,
    // _id of the member whose actions menu is open
    openMenuUserId: null,
    status: 'loading'
  }),
  async mounted() {
    window.pageState = this;

    const { workspace, users, invitations } = await mothership.getWorkspaceTeam();
    this.workspace = workspace;
    this.users = users;
    this.invitations = invitations;
    this.status = 'loaded';
  },
  computed: {
    paymentLink() {
      return 'https://buy.stripe.com/3csaFg8XTdd0d6U7sy?client_reference_id=' + this.workspace?._id;
      // return 'https://buy.stripe.com/test_eVaeYa2jC7565Lq7ss?client_reference_id=' + this.workspace?._id;
    }
  },
  methods: {
    roleLabel(role) {
      return roleInfo[role]?.label ?? role;
    },
    roleDescription(role) {
      return roleInfo[role]?.description ?? '';
    },
    roleClasses(role) {
      return roleInfo[role]?.classes ?? 'bg-muted text-content-secondary ring-edge';
    },
    toggleMenu(user) {
      this.openMenuUserId = this.openMenuUserId === user._id ? null : user._id;
    },
    closeMenu() {
      this.openMenuUserId = null;
    },
    getRolesForUser(user) {
      return this.workspace.members.find(member => member.userId === user._id)?.roles ?? [];
    },
    openEditModal(user) {
      if (this.getRolesForUser(user).includes('owner')) {
        return;
      }

      const roles = this.getRolesForUser(user);
      const nonOwnerRoles = roles.filter(role => role !== 'owner');
      const currentRole = nonOwnerRoles[0] ?? null;
      const editableRole = currentRole ?? (this.workspace?.subscriptionTier ? 'member' : 'dashboards');

      this.showEditModal = {
        user,
        role: editableRole,
        originalRole: currentRole
      };
    },
    closeEditModal() {
      this.showEditModal = null;
    },
    async updateWorkspaceMember() {
      if (this.showEditModal.role === this.showEditModal.originalRole) {
        this.closeEditModal();
        return;
      }

      const { workspace, users } = await mothership.updateWorkspaceMember({
        userId: this.showEditModal.user._id,
        roles: [this.showEditModal.role]
      });

      this.workspace = workspace;
      this.users = users;
      this.closeEditModal();
    },
    async removeFromWorkspace() {
      const { workspace, users } = await mothership.removeFromWorkspace({ userId: this.showRemoveModal._id });
      this.workspace = workspace;
      this.users = users;
      this.showRemoveModal = null;
    },
    async getWorkspaceCustomerPortalLink() {
      const { url } = await mothership.getWorkspaceCustomerPortalLink();
      window.open(url, '_self');
    },
    disableRoleOption(option) {
      if (this.workspace?.subscriptionTier) {
        return false;
      }

      if (this.showEditModal?.originalRole === option) {
        return false;
      }

      return option !== 'dashboards';
    }
  },
  directives: {
    clickOutside: {
      beforeMount(el, binding) {
        el._clickOutside = (event) => {
          if (!(event.target === el || el.contains(event.target))) {
            binding.value();
          }
        };
        document.body.addEventListener('click', el._clickOutside);
      },
      unmounted(el) {
        document.body.removeEventListener('click', el._clickOutside);
      }
    }
  }
});
