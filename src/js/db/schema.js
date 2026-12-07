/**
 * Schema definition for the single shared MonieWay mock database.
 * Mirrors PROJECT.md sections 7.3 and 7.4.
 */
export const SCHEMA_VERSION = 5;

export const COLLECTIONS = {
  settings: {
    primaryKey: 'key',
    searchableFields: ['key'],
    relations: {}
  },
  roles: {
    primaryKey: 'id',
    searchableFields: ['id', 'name', 'description'],
    relations: { permissions: 'permissions.key' }
  },
  permissions: {
    primaryKey: 'key',
    searchableFields: ['key', 'module', 'label'],
    relations: {}
  },
  users: {
    primaryKey: 'id',
    searchableFields: ['id', 'name', 'email', 'phone'],
    relations: { roleId: 'roles.id' }
  },
  agents: {
    primaryKey: 'id',
    searchableFields: ['id', 'name', 'phone', 'zone'],
    relations: { roleId: 'roles.id' }
  },
  customers: {
    primaryKey: 'id',
    searchableFields: ['id', 'name', 'phone', 'address', 'bvnNin'],
    relations: { agentId: 'agents.id' }
  },
  accounts: {
    primaryKey: 'id',
    searchableFields: ['id', 'customerId'],
    relations: { customerId: 'customers.id' }
  },
  bookletBatches: {
    primaryKey: 'id',
    searchableFields: ['id', 'prefix', 'assignedAgentId'],
    relations: { assignedAgentId: 'agents.id' }
  },
  booklets: {
    primaryKey: 'id',
    searchableFields: ['id', 'batchId', 'accountId', 'customerId', 'packageId'],
    relations: {
      batchId: 'bookletBatches.id',
      accountId: 'accounts.id',
      customerId: 'customers.id',
      assignedAgentId: 'agents.id'
    }
  },
  collections: {
    primaryKey: 'id',
    searchableFields: ['id', 'bookletId', 'customerId', 'agentId', 'date'],
    relations: {
      bookletId: 'booklets.id',
      customerId: 'customers.id',
      agentId: 'agents.id'
    }
  },
  collectionAdjustments: {
    primaryKey: 'id',
    searchableFields: ['id', 'collectionId', 'bookletId', 'reason', 'status'],
    relations: {
      collectionId: 'collections.id',
      bookletId: 'booklets.id',
      requestedBy: 'agents.id'
    }
  },
  deposits: {
    primaryKey: 'id',
    searchableFields: ['id', 'agentId', 'date', 'reference'],
    relations: { agentId: 'agents.id' }
  },
  reconciliations: {
    primaryKey: 'id',
    searchableFields: ['id', 'agentId', 'date', 'status'],
    relations: { agentId: 'agents.id', depositId: 'deposits.id' }
  },
  withdrawals: {
    primaryKey: 'id',
    searchableFields: ['id', 'bookletId', 'customerId', 'status', 'type'],
    relations: {
      bookletId: 'booklets.id',
      customerId: 'customers.id'
    }
  },
  grants: {
    primaryKey: 'id',
    searchableFields: ['id', 'cycleLabel', 'status'],
    relations: {}
  },
  grantApplications: {
    primaryKey: 'id',
    searchableFields: ['id', 'grantId', 'customerId', 'purpose', 'status'],
    relations: {
      grantId: 'grants.id',
      customerId: 'customers.id'
    }
  },
  notifications: {
    primaryKey: 'id',
    searchableFields: ['id', 'title', 'message', 'category', 'kind'],
    relations: {}
  },
  auditLog: {
    primaryKey: 'id',
    searchableFields: ['id', 'actorName', 'action', 'entity', 'entityId'],
    relations: {}
  },
  sessions: {
    primaryKey: 'id',
    searchableFields: ['id', 'userId', 'surface'],
    relations: {}
  }
};

export const COLLECTION_NAMES = Object.keys(COLLECTIONS);
