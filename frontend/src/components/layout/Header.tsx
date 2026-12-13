import React, { useState, useEffect } from 'react';
import {
  LogOut, Bell, Search, Check, AlertTriangle,
  Sparkles, Building2, ChevronDown, CheckCircle2
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { CommandPalette } from '@/components/ui/CommandPalette';

interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  type: 'urgent' | 'info' | 'success';
  read: boolean;
  link?: string;
}

type PropertyOption = {
  id: string;
  name: string;
  organizationId: string;
  organizationName: string;
};

const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

export function Header() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotificationDropdown, setShowNotificationDropdown] = useState(false);
  const [showPropertyDropdown, setShowPropertyDropdown] = useState(false);
  const [availableProperties, setAvailableProperties] = useState<PropertyOption[]>([]);
  const [switchingProperty, setSwitchingProperty] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState({ id: '', name: 'Hotel workspace', type: 'Current property' });
  const [currentUser, setCurrentUser] = useState({ name: 'Hotel team member', email: '', role: 'STAFF' });

  useEffect(() => {
    let cancelled = false;
    const loadWorkspace = async () => {
      try {
        const stored = JSON.parse(localStorage.getItem('user') || '{}');
        const name = [stored.firstName, stored.lastName].filter(Boolean).join(' ') || stored.name || 'Hotel team member';
        if (!cancelled) {
          setCurrentUser({ name, email: stored.email || '', role: stored.role || 'STAFF' });
          setSelectedProperty({
            id: stored.propertyId || '',
            name: stored.activePropertyName || localStorage.getItem('active_property_name') || 'Hotel workspace',
            type: stored.organizationRole ? stored.organizationRole.replaceAll('_', ' ') : 'Current property',
          });
        }
        const token = localStorage.getItem('access_token');
        if (!token) return;
        if (stored.propertyId) {
          const contextResponse = await fetch(API + `/properties/${stored.propertyId}/rooms/context`, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            cache: 'no-store',
          });
          if (contextResponse.ok) {
            const context = await contextResponse.json();
            if (!cancelled && context?.name) {
              setSelectedProperty({ id: context.id, name: context.name, type: context.propertyCode || 'Current property' });
              localStorage.setItem('active_property_name', context.name);
            }
          }
        }
        const notificationResponse = await fetch(API + '/notifications', {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        if (notificationResponse.ok) {
          const notificationRows = await notificationResponse.json();
          if (!cancelled) setNotifications((Array.isArray(notificationRows) ? notificationRows : []).map((item: any) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            time: new Date(item.createdAt).toLocaleString(),
            type: item.type,
            read: item.read,
            link: item.link,
          })));
        }
        const response = await fetch(API + '/organizations/available', {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const groups = await response.json();
        const options: PropertyOption[] = Array.isArray(groups)
          ? groups.flatMap((group: any) => (group.properties || []).map((property: any) => ({
              id: property.id,
              name: property.name,
              organizationId: group.organizationId,
              organizationName: group.organizationName,
            })))
          : [];
        if (!cancelled) {
          setAvailableProperties(options);
          const active = options.find(property => property.id === stored.propertyId);
          if (active) setSelectedProperty({ id: active.id, name: active.name, type: active.organizationName });
        }
      } catch { /* Keep the signed-in workspace label when group switching is unavailable. */ }
    };
    void loadWorkspace();
    return () => { cancelled = true; };
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    localStorage.removeItem('active_property_id');
    localStorage.removeItem('active_property_name');
    router.push('/login');
  };

  const markRead = async (id: string) => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token) return;
      const response = await fetch(`${API}/notifications/${id}/read`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` } });
      if (response.ok) setNotifications(previous => previous.map(item => item.id === id ? { ...item, read: true } : item));
    } catch { /* The unread state remains until the server confirms on the next refresh. */ }
  };

  const markAllRead = async () => {
    try {
      const token = localStorage.getItem('access_token');
      if (!token) return;
      const response = await fetch(API + '/notifications/read-all', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      if (response.ok) setNotifications(previous => previous.map(item => ({ ...item, read: true })));
    } catch { /* Keep server state unchanged when the request fails. */ }
  };

  const handleSelectProperty = async (prop: PropertyOption) => {
    if (switchingProperty || prop.id === selectedProperty.id) {
      setShowPropertyDropdown(false);
      return;
    }
    setSwitchingProperty(true);
    try {
      const token = localStorage.getItem('access_token');
      if (!token) throw new Error('Please sign in again.');
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      const isSameGroup = stored.organizationId === prop.organizationId;
      const response = await fetch(API + (isSameGroup ? '/organizations/switch-property' : '/organizations/select'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(isSameGroup
          ? { propertyId: prop.id }
          : { organizationId: prop.organizationId, propertyId: prop.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.access_token) throw new Error(data.message || 'Unable to switch hotel property.');
      const organizationRole = data.organizationRole || stored.organizationRole;
      const role = organizationRole === 'GROUP_OWNER' || organizationRole === 'GROUP_ADMIN'
        ? 'ADMIN' : organizationRole === 'GROUP_MANAGER' ? 'MANAGER' : organizationRole === 'GROUP_VIEWER' ? 'GROUP_VIEWER' : stored.role;
      const nextUser = {
        ...stored, propertyId: prop.id, organizationId: prop.organizationId,
        organizationRole, role, activePropertyName: prop.name,
      };
      localStorage.setItem('access_token', data.access_token);
      localStorage.setItem('user', JSON.stringify(nextUser));
      localStorage.setItem('active_property_id', prop.id);
      localStorage.setItem('active_property_name', prop.name);
      setSelectedProperty({ id: prop.id, name: prop.name, type: prop.organizationName });
      setCurrentUser({ name: [nextUser.firstName, nextUser.lastName].filter(Boolean).join(' ') || nextUser.name || 'Hotel team member', email: nextUser.email || '', role });
      setShowPropertyDropdown(false);
      window.dispatchEvent(new CustomEvent('property_changed', { detail: prop }));
      router.refresh();
      window.location.reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to switch hotel property.');
    } finally {
      setSwitchingProperty(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    router.push('/login');
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleSelectProperty = (prop: typeof DEFAULT_PROPERTY) => {
    setSelectedProperty(prop);
    setShowPropertyDropdown(false);
    localStorage.setItem('active_property_id', prop.id);
    localStorage.setItem('active_property_name', prop.name);
    window.dispatchEvent(new CustomEvent('property_changed', { detail: prop }));
  };

  return (
    <>
      <header className="h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur-md flex items-center justify-between px-6 sticky top-0 z-40">
        {/* Left: Multi-Property Selector & Spotlight Search */}
        <div className="flex items-center gap-4 sm:gap-6">
          
          {/* Verified hotel group property switcher */}
          <div className="relative">
            <button
              onClick={() => setShowPropertyDropdown(previous => !previous)}
              disabled={switchingProperty}
              aria-expanded={showPropertyDropdown}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#eaf3f2] text-[#1b7772]">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="hidden sm:block">
                <div className="flex items-center gap-1.5">
                  <span className="max-w-48 truncate text-xs font-semibold text-slate-900">{selectedProperty.name}</span>
                  {availableProperties.length > 1 && <ChevronDown className="h-3 w-3 text-slate-400" />}
                </div>
                <span className="block text-[10px] font-medium text-slate-500">{switchingProperty ? 'Switching workspace…' : selectedProperty.type}</span>
              </div>
            </button>
            {showPropertyDropdown && (
              <div className="absolute left-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Your hotel workspaces</p>
                {availableProperties.length > 0 ? availableProperties.map(property => (
                  <button
                    key={property.id}
                    onClick={() => void handleSelectProperty(property)}
                    disabled={switchingProperty}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50 ${selectedProperty.id === property.id ? 'bg-[#edf5f3]' : ''}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-slate-800">{property.name}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-400">{property.organizationName}</span>
                    </span>
                    {selectedProperty.id === property.id && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1b7772]" />}
                  </button>
                )) : <p className="px-3 py-4 text-xs leading-relaxed text-slate-500">This account has no multi-property group workspaces. Your current hotel access remains active.</p>}
              </div>
            )}
          </div>

          {/* Quick Search Spotlight Button */}
          <button
            onClick={() => {
              const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true });
              window.dispatchEvent(event);
            }}
            className="hidden md:flex items-center gap-3 px-3.5 py-1.5 rounded-lg border border-slate-200/80 bg-slate-50 hover:bg-slate-100 text-xs font-normal text-slate-500 transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <span>Search actions, rooms, guests...</span>
            <kbd className="px-1.5 py-0.5 text-[10px] rounded border border-slate-200 bg-white font-mono text-slate-400 shadow-2xs">
              Ctrl + K
            </kbd>
          </button>
        </div>

        {/* Right Action Icons & User Profile */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Notifications Trigger */}
          <div className="relative">
            <button
              onClick={() => setShowNotificationDropdown((prev) => !prev)}
              className="relative p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              title="Operational Alerts"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 bg-rose-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Dropdown Drawer */}
            {showNotificationDropdown && (
              <div 
                className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-lg border border-slate-200/90 py-2 z-50 animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900 text-xs">Live Alerts & Tasks</h3>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-600 border border-rose-200">
                        {unreadCount} New
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && currentUser.role !== 'GROUP_VIEWER' && (
                    <button
                      onClick={markAllRead}
                      className="text-xs text-slate-600 hover:text-slate-900 font-medium transition-colors"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No pending operational alerts
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          setShowNotificationDropdown(false);
                          if (!n.read && currentUser.role !== 'GROUP_VIEWER') void markRead(n.id);
                          if (n.link) router.push(n.link);
                        }}
                        className={`p-3.5 hover:bg-slate-50 cursor-pointer transition-colors flex gap-3 items-start ${
                          !n.read ? 'bg-slate-50/70' : ''
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          {n.type === 'urgent' ? (
                            <div className="p-1.5 rounded-md bg-rose-50 text-rose-600">
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </div>
                          ) : n.type === 'success' ? (
                            <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-600">
                              <Check className="w-3.5 h-3.5" />
                            </div>
                          ) : (
                            <div className="p-1.5 rounded-md bg-slate-100 text-slate-600">
                              <Sparkles className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className={`text-xs font-medium ${!n.read ? 'text-slate-900 font-semibold' : 'text-slate-700'}`}>
                              {n.title}
                            </p>
                            <span className="text-[10px] text-slate-400 shrink-0">{n.time}</span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 leading-snug line-clamp-2">{n.description}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/50 text-center">
                  <button 
                    onClick={() => { setShowNotificationDropdown(false); router.push('/reports/audit'); }}
                    className="text-xs text-slate-600 hover:text-slate-900 font-medium"
                  >
                    View System Audit Logs →
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-slate-200"></div>

          {/* User Profile Pill */}
          <div className="flex items-center gap-2.5 pl-1">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-medium text-xs tracking-wider">
              {currentUser.name
                ? currentUser.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .substring(0, 2)
                    .toUpperCase()
                : 'AD'}
            </div>
            <div className="hidden lg:block text-left">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-semibold text-slate-900 leading-none">{currentUser.name}</p>
                {currentUser.role === 'SUPER_ADMIN' && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-100 text-slate-700 uppercase border border-slate-200">
                    Super Admin
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-none">{currentUser.email}</p>
            </div>
          </div>

          {/* Logout Action */}
          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors ml-1"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Global Command Palette Mounted */}
      <CommandPalette />
    </>
  );
}
