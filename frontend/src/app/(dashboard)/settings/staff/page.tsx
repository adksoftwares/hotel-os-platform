"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Users, UserPlus, Search, Edit3, Key, Trash2, 
  CheckCircle2, XCircle, ArrowLeft, Smartphone, Sparkles, 
  Phone, Mail, Lock, Eye, EyeOff, ShieldCheck, RefreshCw, X,
  Building2, Crown, Shield, ChefHat, Briefcase
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { StaffAccount, StaffRole } from '@/lib/staffStorage';

type PropertyOption = { id: string; name: string; isActive: boolean };
type StaffTab = 'ADMIN' | 'MANAGER' | 'WAITER' | 'KITCHEN' | 'MAID';

const TAB_LABELS: Record<StaffTab, string> = {
  ADMIN: 'Hotel Owner',
  MANAGER: 'Hotel Manager',
  WAITER: 'Waiter',
  KITCHEN: 'KOS Maintainer',
  MAID: 'Maid',
};

export default function StaffManagementPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<StaffTab>('ADMIN');
  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [propertyOptions, setPropertyOptions] = useState<PropertyOption[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentUserRole, setCurrentUserRole] = useState<StaffRole>('ADMIN');

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<StaffAccount | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    username: '',
    password: '',
    role: 'ADMIN' as StaffRole,
    property: 'Main Hotel Property',
  });

  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    username: '',
    role: 'ADMIN' as StaffRole,
    property: '',
    isActive: true,
  });

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassText, setShowPassText] = useState(false);

  const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

  const refreshData = async () => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token) { setStaffList([]); return; }
      const res = await fetch(`${apiBase}/auth/staff`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Unable to load staff from the server');
      const remoteUsers: StaffAccount[] = await res.json();
      setStaffList(Array.isArray(remoteUsers) ? remoteUsers : []);
      const signedInUser = JSON.parse(localStorage.getItem('user') || '{}');
      if (signedInUser.role === 'SUPER_ADMIN') {
        const propertyRes = await fetch(`${apiBase}/super-admin/properties`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (propertyRes.ok) setPropertyOptions((await propertyRes.json()).filter((property: PropertyOption) => property.isActive));
      }
    } catch {
      setStaffList([]);
      toast('Staff records could not be loaded from the hotel server.', 'error');
    }
  };

    useEffect(() => {
    refreshData();
    try {
      const stored = localStorage.getItem('user');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.role) {
          setCurrentUserRole(parsed.role);
          if (parsed.role === 'SUPER_ADMIN') {
            setActiveTab('ADMIN');
          } else {
            setActiveTab('MANAGER');
          }
        }
      }
    } catch (_) {}

    const handleSync = () => refreshData();
    window.addEventListener('staff_accounts_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('staff_accounts_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Filter staff by active tab and search query
  const matchesTab = (role: StaffRole, tab: StaffTab) => {
    if (tab === 'KITCHEN') return role === 'KITCHEN' || role === 'CHEF';
    if (tab === 'MAID') return role === 'MAID' || role === 'HOUSEKEEPING';
    return role === tab;
  };

  const filteredStaff = staffList.filter((s) => {
    if (!matchesTab(s.role, activeTab)) return false;
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      return (
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.property && s.property.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const adminCount = staffList.filter((s) => s.role === 'ADMIN').length;
  const managerCount = staffList.filter((s) => s.role === 'MANAGER').length;
  const waiterCount = staffList.filter((s) => s.role === 'WAITER').length;
  const kitchenCount = staffList.filter((s) => s.role === 'KITCHEN' || s.role === 'CHEF').length;
  const maidCount = staffList.filter((s) => s.role === 'MAID' || s.role === 'HOUSEKEEPING').length;

  // Open Create Modal
  const handleOpenCreate = () => {
    const defaultRole: StaffRole =
      currentUserRole === 'SUPER_ADMIN'
        ? activeTab
        : activeTab === 'ADMIN'
        ? 'MANAGER'
        : activeTab;
    const storedUser = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('user') || '{}') : {};
    const defaultProp =
      currentUserRole === 'SUPER_ADMIN'
        ? propertyOptions[0]?.name || 'Grand ADK Hotel'
        : storedUser.activePropertyName || localStorage.getItem('active_property_name') || 'Grand ADK Hotel';
    setFormData({
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      username: '',
      password: '',
      role: defaultRole,
      property: defaultProp,
    });
    setShowPassText(false);
    setShowCreateModal(true);
  };

  // Submit Create Form
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.firstName.trim() || !formData.lastName.trim() || !formData.phone.trim() ||
        !formData.email.trim() || !formData.username.trim() || !formData.password.trim()) {
      toast('Complete all required staff fields.', 'error'); return;
    }
    if (formData.password.length < 4) {
      toast('Password must contain at least 4 characters.', 'error'); return;
    }
    const token = localStorage.getItem('access_token');
    if (!token) { toast('Please sign in again.', 'error'); return; }
    try {
      const res = await fetch(`${apiBase}/auth/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          firstName: formData.firstName.trim(), lastName: formData.lastName.trim(),
          phone: formData.phone.trim(), email: formData.email.trim().toLowerCase(),
          username: formData.username.trim().toLowerCase(), password: formData.password,
          role: formData.role, property: formData.property.trim(),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Staff account could not be created.');
      toast(`Account for ${result.firstName} ${result.lastName} created successfully.`, 'success');
      setShowCreateModal(false);
      setFormData({ firstName:'', lastName:'', phone:'', email:'', username:'', password:'', role:activeTab, property:'' });
      await refreshData();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Staff account could not be created.', 'error');
    }
  };

    // Open Edit Modal
  const handleOpenEdit = (staff: StaffAccount) => {
    setSelectedStaff(staff);
    setEditFormData({
      firstName: staff.firstName,
      lastName: staff.lastName,
      phone: staff.phone,
      email: staff.email,
      username: staff.username,
      role: staff.role,
      property: staff.property || 'Grand ADK Hotel',
      isActive: staff.isActive,
    });
    setShowEditModal(true);
  };

  // Submit Edit Form
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff) return;
    const token = localStorage.getItem('access_token');
    if (!token) { toast('Please sign in again.', 'error'); return; }
    try {
      const res = await fetch(`${apiBase}/auth/staff/${encodeURIComponent(selectedStaff.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          firstName: editFormData.firstName.trim(), lastName: editFormData.lastName.trim(),
          phone: editFormData.phone.trim(), email: editFormData.email.trim().toLowerCase(),
          username: editFormData.username.trim().toLowerCase(), role: editFormData.role,
          isActive: editFormData.isActive,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Staff account could not be updated.');
      toast('Staff account updated.', 'success');
      setShowEditModal(false); setSelectedStaff(null); await refreshData();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Staff account could not be updated.', 'error');
    }
  };

    // Open Reset Password Modal
  const handleOpenReset = (staff: StaffAccount) => {
    setSelectedStaff(staff);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassText(false);
    setShowResetModal(true);
  };

  // Submit Password Reset
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff) return;
    if (newPassword.length < 4) { toast('Password must contain at least 4 characters.', 'error'); return; }
    if (newPassword !== confirmPassword) { toast('Passwords do not match.', 'error'); return; }
    const token = localStorage.getItem('access_token');
    if (!token) { toast('Please sign in again.', 'error'); return; }
    try {
      const res = await fetch(`${apiBase}/auth/staff/${encodeURIComponent(selectedStaff.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ password: newPassword }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Password could not be changed.');
      toast('Password updated on the hotel server.', 'success');
      setShowResetModal(false); setSelectedStaff(null); setNewPassword(''); setConfirmPassword('');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Password could not be changed.', 'error');
    }
  };

    // Generate random password
  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let rand =
      activeTab === 'ADMIN' ? 'Owner@' :
      activeTab === 'MANAGER' ? 'Mgr@' :
      activeTab === 'WAITER' ? 'Wait@' :
      activeTab === 'KITCHEN' ? 'Kos@' : 'Maid@';
    for (let i = 0; i < 10; i++) {
      rand += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(rand);
    setConfirmPassword(rand);
  };

  // Toggle Active/Inactive
  const handleToggleActive = async (staff: StaffAccount) => {
    const token = localStorage.getItem('access_token');
    if (!token) { toast('Please sign in again.', 'error'); return; }
    try {
      const res = await fetch(`${apiBase}/auth/staff/${encodeURIComponent(staff.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !staff.isActive }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Account status could not be changed.');
      toast(`Account is now ${!staff.isActive ? 'active' : 'suspended'}.`, 'success');
      await refreshData();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Account status could not be changed.', 'error');
    }
  };

    // Delete staff
  const handleDeleteConfirm = async () => {
    if (!selectedStaff) return;
    const token = localStorage.getItem('access_token');
    if (!token) { toast('Please sign in again.', 'error'); return; }
    try {
      const res = await fetch(`${apiBase}/auth/staff/${encodeURIComponent(selectedStaff.id)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Staff account could not be deleted.');
      toast('Staff account deleted.', 'success');
      setShowDeleteModal(false); setSelectedStaff(null); await refreshData();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Staff account could not be deleted.', 'error');
    }
  };

    return (
    <div className="hotel-page">
      {/* Top Breadcrumb & Header */}
      <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <Link
              href="/settings"
              className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Settings</span>
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-slate-100 text-slate-800 shadow-xs border border-slate-200">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Staff & Hotel Admin Hub</h1>
                {currentUserRole === 'SUPER_ADMIN' && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 flex items-center gap-1">
                    <Crown className="w-3 h-3 text-amber-500" /> Super Admin Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {currentUserRole === 'SUPER_ADMIN'
                  ? 'Super Admin creates Hotel Owners. Hotel Owners create Managers, Waiters, KOS Maintainers, and Maids.'
                  : 'Hotel Owner Governance: Provision and manage Hotel Managers, Waiters, KOS Maintainers, and Maids for your property.'}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={handleOpenCreate}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-white font-bold text-xs transition-colors shadow-sm ${
            activeTab === 'ADMIN'
              ? 'bg-slate-900 hover:bg-slate-800'
              : 'bg-emerald-600 hover:bg-emerald-500'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>
            + Create {TAB_LABELS[activeTab]} Account
          </span>
        </button>
      </div>

      {/* Tabs Bar: Hotel Owners (Super Admin only), Hotel Managers, Waiters, KOS Maintainers & Maids */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Tab 1: Hotel Owners (Super Admin Control) */}
          {currentUserRole === 'SUPER_ADMIN' && (
            <button
              onClick={() => setActiveTab('ADMIN')}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all shrink-0 ${
                activeTab === 'ADMIN'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              <span>Hotel Owners</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                activeTab === 'ADMIN' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {adminCount}
              </span>
            </button>
          )}

          {/* Tab 2: Hotel Managers */}
          <button
            onClick={() => setActiveTab('MANAGER')}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all shrink-0 ${
              activeTab === 'MANAGER'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 text-sky-500" />
            <span>Hotel Managers</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'MANAGER' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {managerCount}
            </span>
          </button>

          {/* Tab 3: Waiters */}
          <button
            onClick={() => setActiveTab('WAITER')}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all shrink-0 ${
              activeTab === 'WAITER'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-amber-400" />
            <span>Waiters (POS)</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'WAITER' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {waiterCount}
            </span>
          </button>

          {/* Tab 4: KOS Maintainers */}
          <button
            onClick={() => setActiveTab('KITCHEN')}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all shrink-0 ${
              activeTab === 'KITCHEN'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ChefHat className="w-3.5 h-3.5 text-orange-500" />
            <span>KOS Maintainers</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'KITCHEN' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {kitchenCount}
            </span>
          </button>

          {/* Tab 5: Maids */}
          <button
            onClick={() => setActiveTab('MAID')}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl font-bold text-xs transition-all shrink-0 ${
              activeTab === 'MAID'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Maids</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'MAID' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'
            }`}>
              {maidCount}
            </span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${TAB_LABELS[activeTab].toLowerCase()}s...`}
            className="w-full pl-9 pr-3 py-2 bg-white rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-slate-900/20 font-medium"
          />
        </div>
      </div>

      {/* Super Admin Control Banner (Displayed when on Hotel Owners Tab) */}
      {activeTab === 'ADMIN' && currentUserRole === 'SUPER_ADMIN' && (
        <div className="mb-4 p-4 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm border border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-800 text-amber-400 flex items-center justify-center shrink-0 border border-slate-700 shadow-inner">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight">Super Admin: Hotel Owner Provisioning</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  Property Ownership
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Super Admin creates Hotel Owners. Each Hotel Owner manages their hotel and creates Hotel Managers, Waiters, KOS Maintainers, and Maids.
              </p>
            </div>
          </div>
          <button
            onClick={handleOpenCreate}
            className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            <span>+ Add Hotel Owner</span>
          </button>
        </div>
      )}

      {/* Staff Accounts Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 pl-5 whitespace-nowrap">
                  {TAB_LABELS[activeTab]}
                </th>
                <th className="py-3 px-4 whitespace-nowrap">Property & Access</th>
                <th className="py-3 px-4 whitespace-nowrap">Contact</th>
                <th className="py-3 px-4 whitespace-nowrap">Status & Shift</th>
                <th className="py-3 px-4 pr-5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 text-xs">
                    No {TAB_LABELS[activeTab].toLowerCase()} accounts found matching your query.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((staff) => (
                  <tr key={staff.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4 pl-5 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center font-bold text-xs shadow-xs ${
                          staff.role === 'ADMIN'
                            ? 'bg-slate-100 text-slate-800 border border-slate-200'
                            : staff.role === 'MANAGER'
                            ? 'bg-sky-100 text-sky-800 border border-sky-200'
                            : staff.role === 'WAITER'
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : staff.role === 'KITCHEN' || staff.role === 'CHEF'
                            ? 'bg-orange-100 text-orange-800 border border-orange-200'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}>
                          {staff.role === 'ADMIN' ? (
                            <Crown className="w-4 h-4 text-amber-500" />
                          ) : (
                            `${staff.firstName[0] || ''}${staff.lastName[0] || ''}`
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-900 text-xs">
                              {staff.firstName} {staff.lastName}
                            </span>
                            {staff.role === 'ADMIN' && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                Owner
                              </span>
                            )}
                            {staff.role === 'MANAGER' && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                Manager
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 block mt-0.5" title={`User ID: ${staff.id}`}>
                            @{staff.username}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[160px]">
                            {staff.property || 'Main Flagship Hotel'}
                          </span>
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
                          staff.role === 'ADMIN'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : staff.role === 'MANAGER'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : staff.role === 'WAITER'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : staff.role === 'KITCHEN' || staff.role === 'CHEF'
                            ? 'bg-orange-50 text-orange-800 border-orange-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}>
                          {staff.role === 'ADMIN' ? (
                            <>
                              <Crown className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                              <span>Hotel Owner</span>
                            </>
                          ) : staff.role === 'MANAGER' ? (
                            <>
                              <Briefcase className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                              <span>Hotel Manager</span>
                            </>
                          ) : staff.role === 'WAITER' ? (
                            <>
                              <Smartphone className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                              <span>Waiter (POS)</span>
                            </>
                          ) : staff.role === 'KITCHEN' || staff.role === 'CHEF' ? (
                            <>
                              <ChefHat className="w-2.5 h-2.5 text-orange-600 shrink-0" />
                              <span>KOS Maintainer</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                              <span>Maids</span>
                            </>
                          )}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{staff.email}</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{staff.phone || 'No phone set'}</span>
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="space-y-1">
                        <button
                          onClick={() => handleToggleActive(staff)}
                          title="Click to toggle account status"
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-all whitespace-nowrap ${
                            staff.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {staff.isActive ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Active</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 shrink-0" />
                              <span>Suspended</span>
                            </>
                          )}
                        </button>
                        <span className="block text-[11px] text-slate-400">
                          {staff.lastLogin || 'No shift yet'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenEdit(staff)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                          title="Edit profile & contact details"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>Edit</span>
                        </button>

                        <button
                          onClick={() => handleOpenReset(staff)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                          title="Reset workstation password"
                        >
                          <Key className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Reset Password</span>
                        </button>

                        <button
                          onClick={() => {
                            setSelectedStaff(staff);
                            setShowDeleteModal(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                          title="Delete account"
                          aria-label="Delete account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE ACCOUNT MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowCreateModal(false)} />
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 sm:p-7 z-10 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl ${
                  formData.role === 'ADMIN' ? 'bg-slate-100 text-slate-800' : 'bg-blue-50 text-blue-700'
                }`}>
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Create {TAB_LABELS[(formData.role as StaffTab) in TAB_LABELS ? (formData.role as StaffTab) : 'MANAGER']} Account
                  </h3>
                  <p className="text-xs text-slate-500">
                    {formData.role === 'ADMIN'
                      ? 'Super Admin Provisioning: Create a Hotel Owner account for a property'
                      : 'Hotel Owner Provisioning: Create property operations staff account'}
                  </p>
                </div>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3.5 text-xs">
              {/* Account Role Selector */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Account Role *</label>
                <div className={`grid gap-2 ${currentUserRole === 'SUPER_ADMIN' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
                  {currentUserRole === 'SUPER_ADMIN' && (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, role: 'ADMIN' })}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                        formData.role === 'ADMIN'
                          ? 'bg-slate-900 border-slate-900 text-white ring-2 ring-slate-900/20 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Crown className={`w-4 h-4 ${formData.role === 'ADMIN' ? 'text-amber-400' : 'text-slate-500'}`} />
                      <span>Hotel Owner</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'MANAGER' })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                      formData.role === 'MANAGER'
                        ? 'bg-sky-50 border-sky-300 text-sky-900 ring-2 ring-sky-400/30 font-bold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Briefcase className="w-4 h-4 text-sky-600" />
                    <span>Hotel Manager</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'WAITER' })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                      formData.role === 'WAITER'
                        ? 'bg-amber-50 border-amber-300 text-amber-900 ring-2 ring-amber-400/30 font-bold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 text-amber-500" />
                    <span>Waiter</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'KITCHEN' })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                      formData.role === 'KITCHEN'
                        ? 'bg-orange-50 border-orange-300 text-orange-900 ring-2 ring-orange-400/30 font-bold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <ChefHat className="w-4 h-4 text-orange-500" />
                    <span>KOS Maintainer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, role: 'MAID' })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                      formData.role === 'MAID'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 ring-2 ring-emerald-400/30 font-bold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <span>Maids</span>
                  </button>
                </div>
              </div>

              {/* Property Assignment (Crucial for Hotel Admins) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Assigned Hotel Property / Branch {formData.role === 'ADMIN' ? '*' : '(Optional)'}
                </label>
                {currentUserRole === 'SUPER_ADMIN' && propertyOptions.length > 0 ? (
                  <select
                    required={formData.role !== 'SUPER_ADMIN'}
                    value={formData.property}
                    onChange={(e) => setFormData({ ...formData, property: e.target.value })}
                    className="hotel-input text-xs"
                  >
                    <option value="">Select a property</option>
                    {propertyOptions.map((property) => <option key={property.id} value={property.name}>{property.name}</option>)}
                  </select>
                ) : (
                  <input
                    type="text"
                    readOnly
                    value={formData.property}
                    className="hotel-input text-xs bg-slate-50"
                  />
                )}
              </div>

              {/* Name Fields */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    placeholder={formData.role === 'ADMIN' ? 'e.g. Siddharth' : 'e.g. Karthik'}
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    placeholder={formData.role === 'ADMIN' ? 'e.g. Varma' : 'e.g. Raman'}
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
              </div>

              {/* Phone & Email */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. +91 98765 43210"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder={formData.role === 'ADMIN' ? 'e.g. admin.resort@hotel.com' : 'e.g. staff@hotel.com'}
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
              </div>

              {/* Username & Password */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Username (Login ID) *</label>
                  <input
                    type="text"
                    required
                    placeholder={formData.role === 'ADMIN' ? 'e.g. admin_siddharth' : 'e.g. waiter_karthik'}
                    value={formData.username}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    className="hotel-input text-xs font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">Password *</label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
                        let rand = formData.role === 'ADMIN' ? 'Owner@' : formData.role === 'MANAGER' ? 'Mgr@' : formData.role === 'WAITER' ? 'Wait@' : formData.role === 'KITCHEN' ? 'Kos@' : 'Maid@';
                        for (let i = 0; i < 10; i++) {
                          rand += chars.charAt(Math.floor(Math.random() * chars.length));
                        }
                        setFormData({ ...formData, password: rand });
                      }}
                      className="text-[10px] text-slate-700 hover:text-slate-900 hover:underline font-semibold"
                    >
                      Generate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassText ? 'text' : 'password'}
                      required
                      placeholder={formData.role === 'ADMIN' ? 'e.g. Admin@123' : 'e.g. Waiter@123'}
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="hotel-input text-xs pr-8"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassText(!showPassText)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 rounded-xl text-white font-bold text-xs transition-colors shadow-sm ${
                    formData.role === 'ADMIN' ? 'bg-slate-900 hover:bg-slate-800' : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  Save & Activate Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ACCOUNT DETAILS MODAL */}
      {showEditModal && selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowEditModal(false)} />
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 sm:p-7 z-10 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-slate-100 text-slate-700">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Edit Profile: {selectedStaff.firstName} {selectedStaff.lastName}
                  </h3>
                  <p className="text-xs text-slate-500">ID: {selectedStaff.id}</p>
                </div>
              </div>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.firstName}
                    onChange={(e) => setEditFormData({ ...editFormData, firstName: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Last Name *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.lastName}
                    onChange={(e) => setEditFormData({ ...editFormData, lastName: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Property / Branch</label>
                <input
                  type="text"
                  placeholder="e.g. Grand ADK Hotel"
                  value={editFormData.property}
                  readOnly
                  className="hotel-input text-xs bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={editFormData.email}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="hotel-input text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.username}
                    onChange={(e) => setEditFormData({ ...editFormData, username: e.target.value })}
                    className="hotel-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Role Assignment</label>
                  <select
                    value={editFormData.role}
                    onChange={(e) => setEditFormData({ ...editFormData, role: e.target.value as StaffRole })}
                    className="hotel-input text-xs"
                  >
                    {currentUserRole === 'SUPER_ADMIN' && (
                      <option value="ADMIN">Hotel Owner (Full Property Control)</option>
                    )}
                    <option value="MANAGER">Hotel Manager (Operations)</option>
                    <option value="WAITER">Waiter (Waiter POS Handheld)</option>
                    <option value="KITCHEN">KOS Maintainer (Kitchen Display & Menu)</option>
                    <option value="MAID">Maids (Housekeeping)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Account Operational Status</label>
                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={editFormData.isActive}
                      onChange={() => setEditFormData({ ...editFormData, isActive: true })}
                      className="text-slate-900 focus:ring-slate-900"
                    />
                    <span className="font-semibold text-emerald-700">Active</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="status"
                      checked={!editFormData.isActive}
                      onChange={() => setEditFormData({ ...editFormData, isActive: false })}
                      className="text-rose-600 focus:ring-rose-500"
                    />
                    <span className="font-semibold text-rose-700">Suspended / Inactive</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors shadow-sm"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {showResetModal && selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowResetModal(false)} />
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 sm:p-7 z-10 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Reset Password</h3>
                  <p className="text-xs text-slate-500">
                    For {selectedStaff.firstName} {selectedStaff.lastName} (@{selectedStaff.username})
                  </p>
                </div>
              </div>
              <button onClick={() => setShowResetModal(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetSubmit} className="space-y-3.5 text-xs">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={generateRandomPassword}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Generate Strong Password</span>
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Password *</label>
                <div className="relative">
                  <input
                    type={showPassText ? 'text' : 'password'}
                    required
                    placeholder="Enter at least 4 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="hotel-input text-xs pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassText(!showPassText)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showPassText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Confirm New Password *</label>
                <input
                  type={showPassText ? 'text' : 'password'}
                  required
                  placeholder="Repeat new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="hotel-input text-xs"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                The account holder will be required to sign in with this new password on their workstation terminal or handheld.
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors shadow-sm"
                >
                  Set New Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {showDeleteModal && selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowDeleteModal(false)} />
          <div className="relative bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full p-6 text-center z-10 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-1">Delete Account?</h3>
            <p className="text-xs text-slate-500 mb-5 leading-relaxed">
              Are you sure you want to delete the account for <strong className="text-slate-800">{selectedStaff.firstName} {selectedStaff.lastName}</strong> (@{selectedStaff.username})? This action cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="w-1/2 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="w-1/2 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition-colors shadow-sm"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
