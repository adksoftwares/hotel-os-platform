export interface RoomItem {
  id: string;
  roomNumber: string;
  type: string;
  floor: number;
  occupancy: 'Vacant' | 'Occupied' | 'Reserved';
  housekeeping: 'Clean' | 'Dirty' | 'Cleaning' | 'Inspected';
  operational: 'In Service' | 'Out of Order';
  currentGuest?: string;
  reservation?: string;
  pricePerNight: number;
  facilities?: string[];
  capacityAdults?: number;
  capacityChildren?: number;
}

export const POPULAR_FACILITIES = [
  'AC',
  'WiFi',
  'TV',
  'Mini Bar',
  'Safe',
  'Balcony',
  'Bathtub',
  'Room Service',
  'Coffee Maker',
  'Work Desk',
];

export const SAMPLE_ROOMS_FLEET: RoomItem[] = [];

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/$/, '');

export const getActivePropertyId = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    return user.propertyId || localStorage.getItem('active_property_id') || '';
  } catch {
    return localStorage.getItem('active_property_id') || '';
  }
};

export const mapApiRoomToRoomItem = (room: any): RoomItem => {
  const occ = String(room?.occupancyStatus || 'VACANT').toUpperCase();
  const hk = String(room?.housekeepingStatus || 'CLEAN').toUpperCase();
  const op = String(room?.operationalStatus || 'AVAILABLE').toUpperCase();

  return {
    id: String(room.id),
    roomNumber: String(room.roomNumber),
    type: room.roomType?.name || 'Standard Tier',
    floor: Number(room.floor?.level ?? 1) || 1,
    occupancy: occ === 'OCCUPIED' ? 'Occupied' : occ === 'RESERVED' ? 'Reserved' : 'Vacant',
    housekeeping:
      hk === 'DIRTY'
        ? 'Dirty'
        : hk === 'CLEANING'
          ? 'Cleaning'
          : hk === 'INSPECTED' || hk === 'READY'
            ? 'Inspected'
            : 'Clean',
    operational: op === 'AVAILABLE' ? 'In Service' : 'Out of Order',
    pricePerNight: Number(room.roomType?.basePrice ?? 160),
    facilities: Array.isArray(room.amenities) && room.amenities.length > 0 ? room.amenities : ['AC', 'WiFi', 'TV'],
    capacityAdults: Number(room.capacityAdults ?? 2),
    capacityChildren: Number(room.capacityChildren ?? 0),
  };
};

async function roomApiFetch(path: string, init: RequestInit = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...((init.headers || {}) as Record<string, string>),
    },
    cache: 'no-store',
  });
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return {}; } })() : null;
  if (!res.ok) throw new Error((data && data.message) || 'Room server request failed.');
  return data;
}

export const loadHotelRoomsFleet = (): RoomItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const saved = localStorage.getItem('hotel_room_board_state');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (_) {}
  return [];
};

export const saveHotelRoomsFleet = (data: RoomItem[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('hotel_room_board_state', JSON.stringify(data));
    window.dispatchEvent(new CustomEvent('hotel_rooms_changed', { detail: data }));
    window.dispatchEvent(new Event('hotel_rooms_changed'));
  } catch (_) {}
};

export const fetchHotelRoomsFleet = async (): Promise<RoomItem[]> => {
  const propertyId = getActivePropertyId();
  if (!propertyId) return loadHotelRoomsFleet();
  const rows = await roomApiFetch(`/properties/${propertyId}/rooms`);
  const mapped = Array.isArray(rows) ? rows.map(mapApiRoomToRoomItem) : [];
  saveHotelRoomsFleet(mapped);
  return mapped;
};

export const createHotelRoomApi = async (payload: {
  roomNumber: string;
  building?: string;
  floor?: string | number;
  roomType: string;
  adults?: number;
  children?: number;
  extraBeds?: number;
  bedConfiguration?: string;
  facilities?: string[];
  pricePerNight?: number;
}): Promise<RoomItem> => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  const created = await roomApiFetch(`/properties/${propertyId}/rooms`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const mapped = mapApiRoomToRoomItem(created);
  await fetchHotelRoomsFleet();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('reservations_updated'));
  }
  return mapped;
};

export const updateHotelRoomApi = async (
  roomId: string,
  payload: Partial<{
    roomNumber: string;
    type: string;
    floor: number;
    pricePerNight: number;
    facilities: string[];
  }>,
): Promise<RoomItem> => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  const updated = await roomApiFetch(`/properties/${propertyId}/rooms/${roomId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  await fetchHotelRoomsFleet();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('reservations_updated'));
  }
  return mapApiRoomToRoomItem(updated);
};

export const updateRoomHousekeepingApi = async (
  roomId: string,
  status: 'DIRTY' | 'CLEANING' | 'CLEAN' | 'INSPECTED' | 'READY',
) => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  const updated = await roomApiFetch(`/properties/${propertyId}/rooms/${roomId}/housekeeping`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  await fetchHotelRoomsFleet();
  return updated;
};

export const updateRoomOperationalApi = async (
  roomId: string,
  status: 'AVAILABLE' | 'OUT_OF_SERVICE' | 'MAINTENANCE' | 'BLOCKED',
) => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  const updated = await roomApiFetch(`/properties/${propertyId}/rooms/${roomId}/operational`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  await fetchHotelRoomsFleet();
  return updated;
};

export const createRoomMaintenanceIssueApi = async (
  roomId: string,
  issue: string,
  priority: string,
) => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  const normalizedPriority = priority === 'MEDIUM' ? 'NORMAL' : priority;
  return roomApiFetch(`/properties/${propertyId}/rooms/${roomId}/maintenance`, {
    method: 'POST',
    body: JSON.stringify({ issue, priority: normalizedPriority }),
  });
};

export const deleteHotelRoomApi = async (roomId: string) => {
  const propertyId = getActivePropertyId();
  if (!propertyId) throw new Error('No active property selected for this account.');
  await roomApiFetch(`/properties/${propertyId}/rooms/${roomId}`, {
    method: 'DELETE',
  });
  await fetchHotelRoomsFleet();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('reservations_updated'));
  }
};
