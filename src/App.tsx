import React, { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { ERPUser } from './types/erp';
import {
  INITIAL_USERS,
  calculateUserStats,
  toggleUserLock,
  deleteUser,
  updateUser,
} from './utils/userManagement';
import { Sidebar } from './components/Sidebar';
import { UserManagementView } from './components/UserManagementView';
import { PermissionsApprovalsView } from './components/PermissionsApprovalsView';
import { ModuleScreenView } from './components/ModuleScreenView';
import { PermissionsModal } from './components/PermissionsModal';
import { EditUserModal } from './components/EditUserModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { Toast, ToastMessage } from './components/Toast';

import { MasterCreationDashboard } from './components/MasterCreationDashboard';
import { ItemsManagementView } from './components/ItemsManagementView';
import { PartyManagementView } from './components/PartyManagementView';
import { UomManagementView } from './components/UomManagementView';
import {
  INITIAL_MASTER_RECORDS,
  toggleRecordStatus,
} from './utils/masterCreation';
import { MasterRecord } from './types/masterCreation';
import { ItemRecord } from './types/itemManagement';
import { INITIAL_ITEMS, toggleItemStatus } from './utils/itemManagement';
import { PartyRecord } from './types/partyManagement';
import { INITIAL_PARTIES, togglePartyStatus } from './utils/partyManagement';
import { PurchaseOrdersView } from './components/PurchaseOrdersView';
import { PurchaseReceivingView } from './components/PurchaseReceivingView';
import { PurchaseOrder } from './types/purchaseOrders';
import { INITIAL_PURCHASE_ORDERS } from './utils/purchaseOrders';
import {
  fetchErpStoreFromSupabase,
  syncErpStoreToSupabase,
} from './lib/supabase';

export default function App() {
  // Master Creation sub-view ('dashboard' | 'items' | 'party' | 'uom')
  const [masterSubView, setMasterSubView] = useState<'dashboard' | 'items' | 'party' | 'uom'>('dashboard');

  // Master Creation records state
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_master_records');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_MASTER_RECORDS;
  });

  // Items list state
  const [itemsList, setItemsList] = useState<ItemRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_items_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_ITEMS;
  });

  // Party list state
  const [partyList, setPartyList] = useState<PartyRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_parties_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_PARTIES;
  });

  // Purchase Orders state
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_purchase_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_PURCHASE_ORDERS;
  });

  // Hydrate records from Supabase if configured
  useEffect(() => {
    let active = true;
    (async () => {
      const [remoteMaster, remoteItems, remoteParties, remotePOs] = await Promise.all([
        fetchErpStoreFromSupabase<MasterRecord[]>('ssa_master_records'),
        fetchErpStoreFromSupabase<ItemRecord[]>('ssa_items_list'),
        fetchErpStoreFromSupabase<PartyRecord[]>('ssa_parties_list'),
        fetchErpStoreFromSupabase<PurchaseOrder[]>('ssa_purchase_orders'),
      ]);
      if (!active) return;
      if (Array.isArray(remoteMaster) && remoteMaster.length > 0) setMasterRecords(remoteMaster);
      if (Array.isArray(remoteItems) && remoteItems.length > 0) setItemsList(remoteItems);
      if (Array.isArray(remoteParties) && remoteParties.length > 0) setPartyList(remoteParties);
      if (Array.isArray(remotePOs)) setPurchaseOrders(remotePOs);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Save master records, items, parties, and purchase orders to Supabase and localStorage
  useEffect(() => {
    void syncErpStoreToSupabase('ssa_master_records', masterRecords);
  }, [masterRecords]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_items_list', itemsList);
  }, [itemsList]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_parties_list', partyList);
  }, [partyList]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_purchase_orders', purchaseOrders);
  }, [purchaseOrders]);

  const handleCreatePO = (newPO: PurchaseOrder) => {
    setPurchaseOrders((prev) => [newPO, ...prev]);
    addToast(
      'success',
      `Purchase Order ${newPO.poNumber} created successfully for ${newPO.vendorName}.`
    );
  };

  const handleToggleMasterStatus = (id: string) => {
    const updated = toggleRecordStatus(masterRecords, id);
    setMasterRecords(updated);
    const target = updated.find((r) => r.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Record ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  const handleToggleItemStatus = (id: string) => {
    const updated = toggleItemStatus(itemsList, id);
    setItemsList(updated);
    const target = updated.find((i) => i.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Item ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  const handleTogglePartyStatus = (id: string) => {
    const updated = togglePartyStatus(partyList, id);
    setPartyList(updated);
    const target = updated.find((p) => p.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Party ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  // Initialize users from localStorage or default screenshot data
  const [users, setUsers] = useState<ERPUser[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_erp_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_USERS;
  });

  // Current active screen - defaults to master-creation as requested
  const [activeScreenId, setActiveScreenId] = useState<string>('master-creation');

  // Sub-tab in User Management
  const [activeTab, setActiveTab] = useState<'users' | 'permissions'>('users');

  // Modal target states
  const [permissionsUser, setPermissionsUser] = useState<ERPUser | null>(null);
  const [editUser, setEditUser] = useState<ERPUser | null>(null);
  const [resetUser, setResetUser] = useState<ERPUser | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ERPUser | null>(null);

  // Mobile sidebar drawer
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Persist users to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('ssa_erp_users', JSON.stringify(users));
    } catch {
      // ignore
    }
  }, [users]);

  const addToast = (type: 'success' | 'warning' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const currentUser = users.find((u) => u.isCurrentUser) || users[0] || {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
  };

  const stats = calculateUserStats(users);

  // Actions
  const handleCreateUser = (newUser: ERPUser) => {
    setUsers((prev) => [...prev, newUser]);
    addToast('success', `Created user account "${newUser.name}" (${newUser.userId}) with role ${newUser.role}`);
  };

  const handleToggleLock = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (target.isCurrentUser) {
      addToast('warning', 'You cannot lock your own active administrator account.');
      return;
    }
    const updated = toggleUserLock(users, userId);
    setUsers(updated);
    const newStatus = target.status === 'Locked' ? 'Active' : 'Locked';
    addToast(
      newStatus === 'Locked' ? 'warning' : 'success',
      `Account for ${target.name} (${target.userId}) has been ${newStatus.toLowerCase()}.`
    );
  };

  const handleSaveEdit = (userId: string, updates: Partial<ERPUser>) => {
    const updated = updateUser(users, userId, updates);
    setUsers(updated);
    addToast('success', `Updated user information successfully.`);
  };

  const handleSavePermissions = (userId: string, permissions: ERPUser['permissions']) => {
    const updated = users.map((u) => (u.id === userId ? { ...u, permissions } : u));
    setUsers(updated);
    addToast('success', `Module permissions updated and applied.`);
  };

  const handleConfirmDelete = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    const updated = deleteUser(users, userId);
    setUsers(updated);
    if (target) {
      addToast('success', `User ${target.name} (${target.userId}) removed from ERP.`);
    }
  };

  const handleSignOut = () => {
    addToast('info', 'Logged out session for Vishal (Admin). Click anywhere to resume.');
  };

  return (
    <div className="min-h-screen bg-[#fafbfc] flex text-slate-800 antialiased font-sans">
      {/* Sidebar Navigation */}
      <Sidebar
        activeScreenId={activeScreenId}
        onSelectScreen={(screenId) => {
          setActiveScreenId(screenId);
          // If navigating to master-creation from sidebar, return to main dashboard
          if (screenId === 'master-creation') {
            setMasterSubView('dashboard');
          }
          // If navigating from another screen to user-management, ensure users tab is selected
          if (screenId === 'user-management') {
            setActiveTab('users');
          }
        }}
        currentUser={currentUser}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main View Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
        {/* Mobile Header Bar */}
        <header className="md:hidden flex items-center justify-between p-4 bg-white border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-black rounded-lg flex items-center justify-center text-white font-bold text-xs">
                SA
              </div>
              <span className="text-xs font-bold text-slate-900 uppercase">
                Shobhit Sales
              </span>
            </div>
          </div>
          <div className="text-xs text-[#115e38] font-bold font-mono bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md">
            {activeScreenId === 'master-creation'
              ? `${masterRecords.filter((r) => r.status === 'Active').length} Active`
              : `${stats.active} Active`}
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 px-6 lg:px-8 py-6 w-full">
          {activeScreenId === 'master-creation' ? (
            masterSubView === 'items' ? (
              <ItemsManagementView
                items={itemsList}
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onToggleStatus={handleToggleItemStatus}
                onUpdateItems={setItemsList}
              />
            ) : masterSubView === 'party' ? (
              <PartyManagementView
                parties={partyList}
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onToggleStatus={handleTogglePartyStatus}
                onUpdateParties={setPartyList}
              />
            ) : masterSubView === 'uom' ? (
              <UomManagementView
                onBackToDashboard={() => setMasterSubView('dashboard')}
              />
            ) : (
              <MasterCreationDashboard
                records={masterRecords}
                onToggleStatus={handleToggleMasterStatus}
                onOpenItemsView={() => setMasterSubView('items')}
                onOpenPartyView={() => setMasterSubView('party')}
                onOpenUomView={() => setMasterSubView('uom')}
              />
            )
          ) : activeScreenId === 'user-management' ? (
            activeTab === 'users' ? (
              <UserManagementView
                users={users}
                stats={stats}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                onCreateUser={handleCreateUser}
                onToggleLock={handleToggleLock}
                onEditUser={(u) => setEditUser(u)}
                onResetPassword={(u) => setResetUser(u)}
                onDeleteUser={(u) => setDeleteCandidate(u)}
                onOpenPermissions={(u) => setPermissionsUser(u)}
              />
            ) : (
              <PermissionsApprovalsView
                users={users}
                onOpenUserPermissions={(u) => setPermissionsUser(u)}
                onBackToUsers={() => setActiveTab('users')}
              />
            )
          ) : activeScreenId === 'purchase-orders' ? (
            <PurchaseOrdersView
              orders={purchaseOrders}
              itemsList={itemsList}
              partyList={partyList}
              onBackToDashboard={() => setActiveScreenId('master-creation')}
              onNavigateToReceiving={() => setActiveScreenId('purchase-receiving')}
              onCreatePO={handleCreatePO}
              onUpdateOrders={setPurchaseOrders}
            />
          ) : activeScreenId === 'purchase-receiving' ? (
            <PurchaseReceivingView
              orders={purchaseOrders}
              itemsList={itemsList}
              partyList={partyList}
              onNavigateToPO={() => setActiveScreenId('purchase-orders')}
              onNavigateToSO={() => setActiveScreenId('sale-orders')}
              onUpdateOrders={setPurchaseOrders}
            />
          ) : (
            <ModuleScreenView
              moduleId={activeScreenId}
              onBackToUserManagement={() => setActiveScreenId('master-creation')}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {permissionsUser && (
        <PermissionsModal
          user={permissionsUser}
          isOpen={!!permissionsUser}
          onClose={() => setPermissionsUser(null)}
          onSave={handleSavePermissions}
        />
      )}

      {editUser && (
        <EditUserModal
          user={editUser}
          isOpen={!!editUser}
          onClose={() => setEditUser(null)}
          onSave={handleSaveEdit}
        />
      )}

      {resetUser && (
        <ResetPasswordModal
          user={resetUser}
          isOpen={!!resetUser}
          onClose={() => setResetUser(null)}
          onSuccess={(msg) => addToast('success', msg)}
        />
      )}

      {deleteCandidate && (
        <DeleteConfirmModal
          user={deleteCandidate}
          isOpen={!!deleteCandidate}
          onClose={() => setDeleteCandidate(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {/* Toast notifications */}
      <Toast toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}
