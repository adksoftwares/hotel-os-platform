"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Modal } from "@/components/ui/Modal";
import { Wrench, Plus, CheckCircle2, Clock, AlertTriangle, ShieldAlert } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

type Priority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type Status = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

interface MaintenanceIssue {
  id: string;
  roomNumber: string;
  issue: string;
  priority: Priority;
  status: Status;
  reportedAt: string;
}

const mockIssues: MaintenanceIssue[] = [];

export default function MaintenanceKanban() {
  const { toast } = useToast();
  const [issues, setIssues] = useState<MaintenanceIssue[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<Status | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newRoom, setNewRoom] = useState("");
  const [newIssue, setNewIssue] = useState("");
  const [newPriority, setNewPriority] = useState<Priority>("MEDIUM");

  const loadIssues = () => {
    try {
      const saved = localStorage.getItem('hotel_maintenance_issues');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setIssues(parsed);
          return;
        }
      }
      setIssues([]);
    } catch (_) {
      setIssues([]);
    }
  };

  useEffect(() => {
    loadIssues();
    const handleUpdate = () => loadIssues();
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('maintenance_updated', handleUpdate);
    window.addEventListener('focus', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('maintenance_updated', handleUpdate);
      window.removeEventListener('focus', handleUpdate);
    };
  }, []);

  const saveIssues = (newIssues: MaintenanceIssue[]) => {
    setIssues(newIssues);
    try {
      localStorage.setItem('hotel_maintenance_issues', JSON.stringify(newIssues));
      window.dispatchEvent(new Event('maintenance_updated'));
    } catch (_) {}
  };

  const columns: { title: string; status: Status; color: string; badgeColor: string }[] = [
    { title: "Open Issues", status: "OPEN", color: "border-t-rose-500", badgeColor: "bg-rose-100 text-rose-800" },
    { title: "In Progress", status: "IN_PROGRESS", color: "border-t-amber-500", badgeColor: "bg-amber-100 text-amber-800" },
    { title: "Resolved / Testing", status: "RESOLVED", color: "border-t-blue-500", badgeColor: "bg-blue-100 text-blue-800" },
    { title: "Closed & Certified", status: "CLOSED", color: "border-t-emerald-600", badgeColor: "bg-emerald-100 text-emerald-800" },
  ];

  const moveIssue = (id: string, newStatus: Status) => {
    const updated = issues.map((issue) => (issue.id === id ? { ...issue, status: newStatus } : issue));
    saveIssues(updated);
    toast(`Work order #${id} moved to ${newStatus}.`, "info");

    // If an issue is resolved or closed, check if that room has any remaining open issues
    const target = issues.find(i => i.id === id);
    if (target && (newStatus === 'RESOLVED' || newStatus === 'CLOSED')) {
      const remainingOpenForRoom = updated.some(i => i.roomNumber === target.roomNumber && (i.status === 'OPEN' || i.status === 'IN_PROGRESS'));
      if (!remainingOpenForRoom) {
        try {
          const roomBoard = JSON.parse(localStorage.getItem('hotel_room_board_state') || '[]');
          if (Array.isArray(roomBoard)) {
            const updatedRooms = roomBoard.map((r: any) => {
              if (String(r.roomNumber || r.id) === target.roomNumber) {
                return { ...r, operational: 'In Service' };
              }
              return r;
            });
            localStorage.setItem('hotel_room_board_state', JSON.stringify(updatedRooms));
            window.dispatchEvent(new Event('hotel_rooms_changed'));
          }
        } catch (_) {}
      }
    }
  };

  const handleCreateIssue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoom.trim() || !newIssue.trim()) {
      toast("Please enter both Room Number and Issue description.", "error");
      return;
    }
    const created: MaintenanceIssue = {
      id: Date.now().toString(),
      roomNumber: newRoom.trim(),
      issue: newIssue.trim(),
      priority: newPriority,
      status: "OPEN",
      reportedAt: "Just now",
    };
    const updated = [created, ...issues];
    saveIssues(updated);

    // Sync room to 'Out of Order' in Room Board
    try {
      const roomBoard = JSON.parse(localStorage.getItem('hotel_room_board_state') || '[]');
      if (Array.isArray(roomBoard)) {
        const updatedRooms = roomBoard.map((r: any) => {
          if (String(r.roomNumber || r.id) === created.roomNumber) {
            return { ...r, operational: 'Out of Order' };
          }
          return r;
        });
        localStorage.setItem('hotel_room_board_state', JSON.stringify(updatedRooms));
        window.dispatchEvent(new Event('hotel_rooms_changed'));
      }
    } catch (_) {}

    setIsAddModalOpen(false);
    setNewRoom("");
    setNewIssue("");
    setNewPriority("MEDIUM");
    toast(`Maintenance issue for Room ${created.roomNumber} logged.`, "success");
  };

  const getPriorityBadge = (priority: Priority) => {
    switch (priority) {
      case "LOW":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">Low</span>;
      case "MEDIUM":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">Medium</span>;
      case "HIGH":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200">High</span>;
      case "CRITICAL":
        return <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">Critical</span>;
    }
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggingId(id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent, status: Status) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOver(status);
  };

  const handleDrop = (e: React.DragEvent, status: Status) => {
    e.preventDefault();
    if (draggingId) {
      moveIssue(draggingId, status);
    }
    setDraggingId(null);
    setDragOver(null);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOver(null);
  };

  return (
    <div className="hotel-page">
      <PageHeader
        title="Engineering & Maintenance Kanban"
        description="Track physical plant work orders, room repairs, and operational equipment certifications."
        action={
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="hotel-button hotel-button-emerald text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Report Work Order</span>
          </button>
        }
      />

      {/* Kanban Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pb-6 items-start">
        {columns.map((column) => {
          const columnIssues = issues.filter((i) => i.status === column.status);
          const isOver = dragOver === column.status;
          return (
            <div
              key={column.status}
              onDragOver={(e) => handleDragOver(e, column.status)}
              onDrop={(e) => handleDrop(e, column.status)}
              className={`bg-slate-50/80 rounded-xl border border-slate-200 border-t-4 ${column.color} p-3.5 flex flex-col transition-all min-h-[480px] ${
                isOver ? "bg-blue-50/60 ring-2 ring-blue-300" : ""
              }`}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <h2 className="font-bold text-xs uppercase tracking-wider text-slate-700">
                  {column.title}
                </h2>
                <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${column.badgeColor}`}>
                  {columnIssues.length}
                </span>
              </div>

              <div className="flex-1 flex flex-col gap-2.5">
                {columnIssues.length === 0 && (
                  <div className={`flex-1 border-2 border-dashed rounded-lg flex items-center justify-center text-xs text-slate-400 p-6 min-h-[120px] ${
                    isOver ? "border-blue-400 text-blue-500 bg-blue-50" : "border-slate-300"
                  }`}>
                    Drag cards here
                  </div>
                )}
                {columnIssues.map((issue) => (
                  <div
                    key={issue.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, issue.id)}
                    onDragEnd={handleDragEnd}
                    className={`bg-white p-3.5 rounded-lg shadow-2xs border border-slate-200 hover:border-slate-300 hover:shadow-xs flex flex-col gap-2 cursor-grab active:cursor-grabbing select-none transition-all ${
                      draggingId === issue.id ? "opacity-30 scale-95" : "opacity-100"
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                        <Wrench className="w-3.5 h-3.5 text-slate-500" />
                        <span>Room {issue.roomNumber}</span>
                      </div>
                      {getPriorityBadge(issue.priority)}
                    </div>
                    <p className="text-xs text-slate-700 leading-snug">{issue.issue}</p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                      <span>{issue.reportedAt}</span>
                    </div>

                    {/* Accessible Status Move Buttons for keyboard / touch users */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {columns.map(
                        (c) =>
                          c.status !== issue.status && (
                            <button
                              key={c.status}
                              onClick={() => moveIssue(issue.id, c.status)}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
                            >
                              → {c.title.split(" ")[0]}
                            </button>
                          )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Report Maintenance Issue Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Report Engineering Work Order"
      >
        <form onSubmit={handleCreateIssue} className="space-y-5">
          <div className="space-y-1"><p className="text-xs font-semibold text-slate-700">Where is the problem? *</p><input type="text" placeholder="Room 204, kitchen, lobby…" value={newRoom} onChange={(e) => setNewRoom(e.target.value)} className="hotel-input" required /><p className="text-[11px] text-slate-500">Enter a room number or the name of the affected area.</p></div>
          <div className="space-y-1"><p className="text-xs font-semibold text-slate-700">What needs fixing? *</p><textarea rows={3} maxLength={1500} placeholder="Briefly describe the problem…" value={newIssue} onChange={(e) => setNewIssue(e.target.value)} className="hotel-input min-h-[96px] resize-y" required /></div>
          <fieldset className="space-y-2"><legend className="text-xs font-semibold text-slate-700">How urgent is it?</legend><div className="grid grid-cols-2 gap-2">
            {([{value:"LOW",title:"Low",hint:"Minor issue"},{value:"MEDIUM",title:"Medium",hint:"Can wait briefly"},{value:"HIGH",title:"High",hint:"Affects guest service"},{value:"CRITICAL",title:"Critical",hint:"Safety or room unavailable"}] as const).map(option => <label key={option.value} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition-colors ${newPriority===option.value?"border-slate-800 bg-slate-50 ring-1 ring-slate-800":"border-slate-200 hover:border-slate-300"}`}><input type="radio" name="maintenance-priority" value={option.value} checked={newPriority===option.value} onChange={()=>setNewPriority(option.value)} className="mt-0.5 h-4 w-4 accent-slate-800"/><span><span className="block text-xs font-semibold text-slate-800">{option.title}</span><span className="mt-0.5 block text-[10px] leading-4 text-slate-500">{option.hint}</span></span></label>)}
          </div></fieldset>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setIsAddModalOpen(false)} className="hotel-button hotel-button-secondary">Cancel</button><button type="submit" disabled={!newRoom.trim()||!newIssue.trim()} className="hotel-button hotel-button-primary disabled:cursor-not-allowed disabled:opacity-50">Create work order</button></div>
        </form>
      </Modal>
    </div>
  );
}
