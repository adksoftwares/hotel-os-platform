"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Key, CalendarCheck, BedDouble, Utensils, ChefHat,
  Package, Wrench, BarChart3, Settings, Building2, List, Users, Crown,
  MessageSquare, Wallet, Plug, CreditCard, ChevronRight, Receipt, ClipboardCheck,
} from 'lucide-react';

interface NavItem {
  name: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  roles?: string[];
}
interface NavGroup { label: string; items: NavItem[]; }

const ADMIN = ['SUPER_ADMIN','ADMIN','MANAGER'];
const navGroups: NavGroup[] = [
  { label: 'OVERVIEW', items: [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard, roles: [...ADMIN,'GROUP_VIEWER','AUDITOR'] },
  ]},
  { label: 'GUEST EXPERIENCE', items: [
    { name: 'Front Desk & Stays', path: '/front-desk', icon: Key, roles: [...ADMIN,'FRONT_OFFICE','RECEPTIONIST'] },
    { name: 'Reservations', path: '/reservations', icon: CalendarCheck, roles: [...ADMIN,'FRONT_OFFICE','RECEPTIONIST','RESERVATIONS'] },
    { name: 'Rooms', path: '/rooms', icon: BedDouble, roles: [...ADMIN,'GROUP_VIEWER','AUDITOR','FRONT_OFFICE','RECEPTIONIST','RESERVATIONS','MAID','HOUSEKEEPING','MAINTENANCE'] },
    { name: 'Guest Feedback', path: '/feedback', icon: MessageSquare, roles: [...ADMIN,'FRONT_OFFICE','RECEPTIONIST'] },
  ]},
  { label: 'FOOD & BEVERAGE', items: [
    { name: 'Restaurant POS', path: '/pos', icon: Utensils, roles: [...ADMIN,'WAITER'] },
    { name: 'Menu Management', path: '/restaurant/menu', icon: List, roles: [...ADMIN,'CHEF','KITCHEN'] },
    { name: 'Kitchen Display', path: '/kitchen', icon: ChefHat, roles: [...ADMIN,'CHEF','KITCHEN'] },
  ]},
  { label: 'OPERATIONS', items: [
    { name: 'Housekeeping', path: '/rooms/housekeeper', icon: ClipboardCheck, roles: [...ADMIN,'MAID','HOUSEKEEPING'] },
    { name: 'Inventory & Stock', path: '/inventory', icon: Package, roles: [...ADMIN,'INVENTORY'] },
    { name: 'Cashier Shifts', path: '/cashier', icon: Wallet, roles: [...ADMIN,'CASHIER'] },
    { name: 'Billing & Folios', path: '/billing', icon: Receipt, roles: [...ADMIN,'CASHIER','FRONT_OFFICE','RECEPTIONIST'] },
    { name: 'Maintenance', path: '/maintenance', icon: Wrench, roles: [...ADMIN,'MAINTENANCE'] },
  ]},
  { label: 'BUSINESS MANAGEMENT', items: [
    { name: 'Staff Accounts', path: '/settings/staff', icon: Users, roles: ['SUPER_ADMIN','ADMIN'] },
    { name: 'Reports & Analytics', path: '/reports', icon: BarChart3, roles: [...ADMIN,'AUDITOR','GROUP_VIEWER'] },
    { name: 'Hotel Settings', path: '/settings', icon: Settings, roles: ['SUPER_ADMIN','ADMIN'] },
    { name: 'Subscriptions', path: '/subscriptions', icon: CreditCard, roles: [...ADMIN] },
    { name: 'Integrations', path: '/integrations', icon: Plug, roles: [...ADMIN] },
  ]},
];

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

export function Sidebar() {
  const pathname = usePathname();
  const [currentRole, setCurrentRole] = useState('STAFF');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [property, setProperty] = useState({ name: 'Hotel workspace', code: 'Property access' });

  useEffect(() => {
    let cancelled = false;
    const loadContext = async () => {
      try {
        const user = JSON.parse(localStorage.getItem('user') || '{}');
        const role = user.role || user.accountRole || 'STAFF';
        if (!cancelled) {
          setCurrentRole(role);
          setIsSuperAdmin(role === 'SUPER_ADMIN');
          setProperty({
            name: user.activePropertyName || localStorage.getItem('active_property_name') || 'Hotel workspace',
            code: user.propertyCode || 'Active property',
          });
        }
        if (!user.propertyId) return;
        const token = localStorage.getItem('access_token');
        if (!token) return;
        const response = await fetch(`${API}/properties/${user.propertyId}/rooms/context`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && data?.name) {
          setProperty({ name: data.name, code: data.propertyCode || 'Active property' });
          localStorage.setItem('active_property_name', data.name);
        }
      } catch { /* Keep the neutral workspace label when context is unavailable. */ }
    };
    void loadContext();
    return () => { cancelled = true; };
  }, []);

  const visibleGroups = navGroups
    .map(group => ({ ...group, items: group.items.filter(item => !item.roles || item.roles.includes(currentRole)) }))
    .filter(group => group.items.length > 0);
  const isActive = (path: string) => path === '/' ? pathname === '/' : pathname.startsWith(path);

  return (
    <aside className="hotel-sidebar flex min-h-screen w-[264px] shrink-0 flex-col select-none border-r border-slate-200 bg-white text-slate-700">
      <div className="flex h-[76px] items-center border-b border-slate-100 px-5">
        <Link href={isSuperAdmin ? '/super-admin' : '/'} className="group flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#123b43] text-white shadow-sm transition group-hover:bg-[#174b54]"><Building2 className="h-5 w-5" /></div>
          <div><span className="block text-[15px] font-bold tracking-tight text-[#172b32]">ADK Hotel OS</span><span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Hospitality Suite</span></div>
        </Link>
      </div>
      <nav aria-label="Main Navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {isSuperAdmin && <div className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Platform</p>
          <Link href="/super-admin" aria-current={pathname.startsWith('/super-admin') ? 'page' : undefined} className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition ${pathname.startsWith('/super-admin') ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-100' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
            <Crown className="h-[17px] w-[17px] text-amber-600" /><span>Super Admin Control</span><ChevronRight className="ml-auto h-3.5 w-3.5 opacity-50" />
          </Link>
        </div>}
        {visibleGroups.map(group => <div key={group.label} className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{group.label}</p>
          {group.items.map(item => {
            const active = isActive(item.path);
            const Icon = item.icon;
            return <Link key={item.path} href={item.path} aria-current={active ? 'page' : undefined} className={`group flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-[12.5px] font-medium transition-all duration-150 ${active ? 'bg-[#eaf3f2] text-[#123b43] shadow-[inset_3px_0_0_#1b7772]' : 'text-slate-600 hover:bg-slate-50 hover:text-[#172b32]'}`}>
              <Icon className={`h-[17px] w-[17px] shrink-0 transition-colors ${active ? 'text-[#1b7772]' : 'text-slate-400 group-hover:text-slate-600'}`} />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.badge && <span className="rounded-md bg-[#eaf3f2] px-1.5 py-0.5 text-[9px] font-bold text-[#1b7772]">{item.badge}</span>}
            </Link>;
          })}
        </div>)}
      </nav>
      <div className="border-t border-slate-100 bg-[#fbfcfc] p-4">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#edf4f3] text-[#1b7772]"><Building2 className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold text-slate-800">{property.name}</p><p className="mt-0.5 truncate text-[10px] text-slate-400">{property.code}</p></div>
          <span className="h-2 w-2 rounded-full bg-emerald-500 ring-4 ring-emerald-50" />
        </div>
        <p className="mt-3 text-center text-[9px] font-medium tracking-wide text-slate-400">ADK HOSPITALITY PLATFORM · v2.4</p>
      </div>
    </aside>
  );
}
