import React, { useState, useMemo, useRef, useEffect } from 'react';
import { SearchablePicker } from './SearchablePicker';
import {
  Plus,
  Bell,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  GripVertical,
  AlertTriangle,
  Clock,
  CalendarDays,
  CheckCircle2,
  Flame,
  MessageSquare,
  Paperclip,
  User,
  Building2,
  Calendar,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  CheckCheck,
  ClipboardList,
  Loader2,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import {
  TaskActivityLog,
  TaskAttachment,
  TaskComment,
  TaskFilterTab,
  TaskFormInput,
  TaskGroupKey,
  TaskNotification,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskSummaryTab,
} from '../types/taskManagement';
import {
  BUSINESS_TIMEZONE,
  TASK_DEPARTMENTS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  calculateTaskCounts,
  canCreateTask,
  canUpdateTaskStatus,
  classifyTaskGroup,
  filterTasks,
  formatTaskTimestamp,
  getAuthorizedTasks,
  getBusinessTodayIso,
  getNotificationBadgeMeta,
  getTaskActivityChronological,
  getTaskAttachmentsList,
  getTaskCommentsChronological,
  groupAndSortTasks,
  isAdminUser,
} from '../utils/taskManagement';
import { StagedAttachment, TaskFormModal } from './TaskFormModal';
import { TaskDetailModal } from './TaskDetailModal';

interface TaskManagementViewProps {
  tasks: TaskRecord[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  activityLogs: TaskActivityLog[];
  notifications: TaskNotification[];
  employees: ERPUser[];
  currentUser: ERPUser;
  isLoading?: boolean;
  onCreateTask: (input: TaskFormInput, newAttachments: StagedAttachment[]) => TaskRecord;
  onEditTask: (
    taskId: string,
    input: TaskFormInput,
    newAttachments: StagedAttachment[]
  ) => void;
  onChangeStatus: (taskId: string, nextStatus: TaskStatus) => void;
  onReassignTask: (taskId: string, nextEmployeeId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onReorderWithinGroup: (draggedTaskId: string, targetTaskId: string) => void;
  onAddComment: (taskId: string, body: string) => void;
  onAddAttachments: (taskId: string, items: StagedAttachment[]) => void;
  onMarkNotificationRead: (notificationId: string) => void;
  onMarkAllNotificationsRead: () => void;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  Low: 'bg-slate-100 text-slate-700 border-slate-200',
  Medium: 'bg-blue-50 text-blue-700 border-blue-200',
  High: 'bg-orange-50 text-orange-700 border-orange-200',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-200',
};

const STATUS_BADGE: Record<TaskStatus, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200',
  Completed: 'bg-emerald-50 text-[#115e38] border-emerald-200',
  'On Hold': 'bg-slate-100 text-slate-700 border-slate-200',
};

interface PendingConfirmAction {
  type: 'complete' | 'delete';
  task: TaskRecord;
}

export const TaskManagementView: React.FC<TaskManagementViewProps> = ({
  tasks,
  comments,
  attachments,
  activityLogs,
  notifications,
  employees,
  currentUser,
  isLoading = false,
  onCreateTask,
  onEditTask,
  onChangeStatus,
  onReassignTask,
  onDeleteTask,
  onReorderWithinGroup,
  onAddComment,
  onAddAttachments,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onNotify,
}) => {
  const todayIso = useMemo(() => getBusinessTodayIso(), []);
  const adminMode = isAdminUser(currentUser);
  const canCreate = canCreateTask(currentUser);

  // Filter & Search States
  const [activeSummaryTab, setActiveSummaryTab] = useState<TaskSummaryTab>('overdue');
  const [filterTab, setFilterTab] = useState<TaskFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'All'>('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Expand / Collapse states: Overdue Tasks expanded by default
  const [expandedGroups, setExpandedGroups] = useState<Record<TaskGroupKey, boolean>>({
    overdue: true,
    due_today: false,
    upcoming: false,
    completed: true,
  });

  // Modals & Popovers
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  // Drag & Drop States
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const groupRefs = useRef<Record<TaskGroupKey, HTMLElement | null>>({
    overdue: null,
    due_today: null,
    upcoming: null,
    completed: null,
  });

  // Close notifications dropdown on outside click
  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  // Authorized tasks for the current logged-in ERP user
  const authorizedTasks = useMemo(
    () => getAuthorizedTasks(tasks, currentUser),
    [tasks, currentUser]
  );

  // Dynamic dashboard counts across authorized tasks
  const counts = useMemo(
    () => calculateTaskCounts(authorizedTasks, todayIso),
    [authorizedTasks, todayIso]
  );

  // Authorized notifications (Admin sees all; Employees see notifications for their authorized tasks)
  const authorizedNotifications = useMemo(() => {
    if (adminMode) return notifications;
    const allowedTaskIds = new Set(authorizedTasks.map((t) => t.id));
    return notifications.filter(
      (n) => n.recipientUserId === currentUser.id || allowedTaskIds.has(n.taskId)
    );
  }, [notifications, adminMode, authorizedTasks, currentUser.id]);

  const unreadCount = useMemo(
    () => authorizedNotifications.filter((n) => !n.isRead).length,
    [authorizedNotifications]
  );

  // Apply Search & Filters
  const filteredTasks = useMemo(
    () =>
      filterTasks(authorizedTasks, {
        filterTab,
        searchQuery,
        employeeId: employeeFilter,
        department: departmentFilter,
        priority: priorityFilter,
        status: statusFilter,
        fromDate,
        toDate,
      }),
    [
      authorizedTasks,
      filterTab,
      searchQuery,
      employeeFilter,
      departmentFilter,
      priorityFilter,
      statusFilter,
      fromDate,
      toDate,
    ]
  );

  // Group strictly by actual Due Date classification
  const groupedTasks = useMemo(
    () => groupAndSortTasks(filteredTasks, todayIso),
    [filteredTasks, todayIso]
  );

  // Comment & attachment counts indexed by taskId for fast card rendering
  const commentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of comments) {
      map.set(c.taskId, (map.get(c.taskId) || 0) + 1);
    }
    return map;
  }, [comments]);

  const attachmentCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of attachments) {
      map.set(a.taskId, (map.get(a.taskId) || 0) + 1);
    }
    return map;
  }, [attachments]);

  const selectedTask = useMemo(
    () => (selectedTaskId ? authorizedTasks.find((t) => t.id === selectedTaskId) || null : null),
    [selectedTaskId, authorizedTasks]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(employeeFilter) ||
    Boolean(departmentFilter) ||
    priorityFilter !== 'All' ||
    statusFilter !== 'All' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const clearAllFilters = () => {
    setSearchQuery('');
    setEmployeeFilter('');
    setDepartmentFilter('');
    setPriorityFilter('All');
    setStatusFilter('All');
    setFromDate('');
    setToDate('');
  };

  const handleSummaryTabClick = (tab: TaskSummaryTab) => {
    setActiveSummaryTab(tab);
    if (filterTab === 'completed') {
      setFilterTab('all');
    }
    setExpandedGroups((prev) => ({
      ...prev,
      [tab]: true,
    }));
    const sectionEl = groupRefs.current[tab];
    if (sectionEl) {
      sectionEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const toggleGroupExpand = (key: TaskGroupKey) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleOpenCreateModal = () => {
    if (!canCreate) {
      onNotify('warning', 'You do not have permission to create new tasks.');
      return;
    }
    setFormMode('create');
    setEditingTask(null);
    setFormModalOpen(true);
  };

  const handleOpenEditModal = (task: TaskRecord) => {
    setFormMode('edit');
    setEditingTask(task);
    setSelectedTaskId(null);
    setFormModalOpen(true);
  };

  const handleSaveTaskForm = (input: TaskFormInput, newAttachments: StagedAttachment[]) => {
    if (formMode === 'create') {
      const created = onCreateTask(input, newAttachments);
      const group = classifyTaskGroup(created, todayIso);
      setExpandedGroups((prev) => ({ ...prev, [group]: true }));
      if (group === 'overdue' || group === 'due_today' || group === 'upcoming') {
        setActiveSummaryTab(group);
      }
      if (filterTab === 'completed') {
        setFilterTab('all');
      }
    } else if (editingTask) {
      onEditTask(editingTask.id, input, newAttachments);
    }
  };

  const handleRequestStatusChange = (task: TaskRecord, nextStatus: TaskStatus) => {
    if (nextStatus === task.status) return;
    if (!canUpdateTaskStatus(currentUser, task)) {
      onNotify('warning', 'You are not authorized to change this task status.');
      return;
    }
    if (nextStatus === 'Completed') {
      setConfirmAction({ type: 'complete', task });
      return;
    }
    onChangeStatus(task.id, nextStatus);
  };

  const handleConfirmActionProceed = () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'complete') {
      onChangeStatus(confirmAction.task.id, 'Completed');
    } else if (confirmAction.type === 'delete') {
      if (selectedTaskId === confirmAction.task.id) {
        setSelectedTaskId(null);
      }
      onDeleteTask(confirmAction.task.id);
    }
    setConfirmAction(null);
  };

  // Drag & Drop Handlers (strictly intra-group)
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    setDraggedTaskId(taskId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOverTask = (e: React.DragEvent, targetTaskId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTaskId !== targetTaskId) {
      setDragOverTaskId(targetTaskId);
    }
  };

  const handleDropOnTask = (e: React.DragEvent, targetTaskId: string) => {
    e.preventDefault();
    const sourceId = draggedTaskId || e.dataTransfer.getData('text/plain');
    setDraggedTaskId(null);
    setDragOverTaskId(null);
    if (!sourceId || sourceId === targetTaskId) return;
    onReorderWithinGroup(sourceId, targetTaskId);
  };

  const handleDragEnd = () => {
    setDraggedTaskId(null);
    setDragOverTaskId(null);
  };

  // Determine which sections to display in strict order: 1. Overdue, 2. Due Today, 3. Upcoming, (+ Completed)
  const visibleSections: Array<{
    key: TaskGroupKey;
    title: string;
    subtitle: string;
    accentBadge: string;
    headerTint: string;
    icon: React.ReactNode;
    items: TaskRecord[];
    allowDrag: boolean;
  }> = [];

  if (filterTab !== 'completed') {
    visibleSections.push(
      {
        key: 'overdue',
        title: 'Overdue Tasks',
        subtitle: 'Past due date and still pending completion',
        accentBadge:
          groupedTasks.overdue.length > 0
            ? 'bg-rose-100 text-rose-700 border-rose-200'
            : 'bg-slate-100 text-slate-600 border-slate-200',
        headerTint:
          groupedTasks.overdue.length > 0 ? 'bg-rose-50/45 border-rose-200/80' : 'bg-white border-slate-200',
        icon: <AlertTriangle className="w-4 h-4 text-rose-600" />,
        items: groupedTasks.overdue,
        allowDrag: true,
      },
      {
        key: 'due_today',
        title: 'Due Today Tasks',
        subtitle: `Scheduled for completion today (${todayIso})`,
        accentBadge:
          groupedTasks.due_today.length > 0
            ? 'bg-amber-100 text-amber-800 border-amber-200'
            : 'bg-slate-100 text-slate-600 border-slate-200',
        headerTint:
          groupedTasks.due_today.length > 0 ? 'bg-amber-50/40 border-amber-200/80' : 'bg-white border-slate-200',
        icon: <Clock className="w-4 h-4 text-amber-600" />,
        items: groupedTasks.due_today,
        allowDrag: true,
      },
      {
        key: 'upcoming',
        title: 'Upcoming Tasks',
        subtitle: 'Scheduled for future due dates',
        accentBadge:
          groupedTasks.upcoming.length > 0
            ? 'bg-emerald-100 text-[#115e38] border-emerald-200'
            : 'bg-slate-100 text-slate-600 border-slate-200',
        headerTint: 'bg-white border-slate-200',
        icon: <CalendarDays className="w-4 h-4 text-[#115e38]" />,
        items: groupedTasks.upcoming,
        allowDrag: true,
      }
    );
  }

  if (
    filterTab === 'completed' ||
    (filterTab === 'all' && groupedTasks.completed.length > 0) ||
    (filterTab === 'urgent' && groupedTasks.completed.length > 0)
  ) {
    visibleSections.push({
      key: 'completed',
      title: 'Completed Tasks',
      subtitle: 'Finished tasks archived out of active pending lists',
      accentBadge: 'bg-emerald-100 text-[#115e38] border-emerald-200',
      headerTint: 'bg-emerald-50/35 border-emerald-200/70',
      icon: <CheckCircle2 className="w-4 h-4 text-[#115e38]" />,
      items: groupedTasks.completed,
      allowDrag: false,
    });
  }

  return (
    <div className="space-y-5 pb-8">
      {/* 1. DASHBOARD HEADER & TOP-RIGHT ACTIONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-tight">
              Task Management
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200">
              <ShieldCheck className="w-3 h-3" />
              <span>{adminMode ? 'Admin · All Employees' : `${currentUser.role} · My Tasks`}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Track overdue follow-ups, daily deliverables &amp; team assignments · Business Date:{' '}
            <span className="font-mono font-semibold text-slate-700">{todayIso}</span> ({BUSINESS_TIMEZONE})
          </p>
        </div>

        {/* Right: Notifications & Add New Task */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          {/* Notifications Bell Popover */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label={`Task Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              aria-expanded={notifOpen}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 shadow-2xs cursor-pointer"
            >
              <Bell className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                role="region"
                aria-label="Task Notifications Panel"
                className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Task Notifications</div>
                    <div className="text-[11px] text-slate-500">
                      {unreadCount} unread · Deduplicated alerts
                    </div>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#115e38] hover:underline cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {authorizedNotifications.length > 0 ? (
                    authorizedNotifications.slice(0, 25).map((notif) => {
                      const meta = getNotificationBadgeMeta(notif.type);
                      return (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            onMarkNotificationRead(notif.id);
                            setSelectedTaskId(notif.taskId);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            notif.isRead ? 'bg-white opacity-75' : 'bg-emerald-50/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">
                              {formatTaskTimestamp(notif.createdAt)}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                            {!notif.isRead && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#115e38] shrink-0" />
                            )}
                            <span>{notif.title}</span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                            {notif.message}
                          </p>
                        </button>
                      );
                    })
                  ) : (
                    <div className="py-8 px-4 text-center text-xs text-slate-400">
                      No notifications yet. Alerts appear automatically for assignments, due dates,
                      completions, and comments.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Add New Task Primary Button */}
          {canCreate && (
            <button
              type="button"
              onClick={handleOpenCreateModal}
              title="Create a new task"
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Task</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. TOP SUMMARY TABS: 1. OVERDUE | 2. DUE TODAY | 3. UPCOMING */}
      <div
        role="tablist"
        aria-label="Task due-date summary tabs"
        className="grid grid-cols-1 md:grid-cols-3 gap-3.5"
      >
        {/* Summary Tab 1: Overdue */}
        <button
          type="button"
          role="tab"
          aria-selected={activeSummaryTab === 'overdue'}
          onClick={() => handleSummaryTabClick('overdue')}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
            activeSummaryTab === 'overdue'
              ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-500/30 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSummaryTab === 'overdue'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 leading-tight">Overdue</div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Past due date · Requires immediate action
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-bold font-mono text-rose-700 tabular-nums leading-none">
              {counts.overdue}
            </div>
            <div className="text-[10px] font-medium text-slate-400 mt-1">tasks</div>
          </div>
        </button>

        {/* Summary Tab 2: Due Today */}
        <button
          type="button"
          role="tab"
          aria-selected={activeSummaryTab === 'due_today'}
          onClick={() => handleSummaryTabClick('due_today')}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
            activeSummaryTab === 'due_today'
              ? 'border-amber-500 bg-amber-50/40 ring-1 ring-amber-500/30 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSummaryTab === 'due_today'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 leading-tight">Due Today</div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Scheduled for today ({todayIso})
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-bold font-mono text-amber-700 tabular-nums leading-none">
              {counts.dueToday}
            </div>
            <div className="text-[10px] font-medium text-slate-400 mt-1">tasks</div>
          </div>
        </button>

        {/* Summary Tab 3: Upcoming */}
        <button
          type="button"
          role="tab"
          aria-selected={activeSummaryTab === 'upcoming'}
          onClick={() => handleSummaryTabClick('upcoming')}
          className={`text-left p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
            activeSummaryTab === 'upcoming'
              ? 'border-[#115e38] bg-[#f2f9f6] ring-1 ring-[#115e38]/30 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                activeSummaryTab === 'upcoming'
                  ? 'bg-[#115e38] text-white'
                  : 'bg-emerald-50 text-[#115e38]'
              }`}
            >
              <CalendarDays className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 leading-tight">Upcoming</div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                Planned work with future due dates
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-bold font-mono text-[#115e38] tabular-nums leading-none">
              {counts.upcoming}
            </div>
            <div className="text-[10px] font-medium text-slate-400 mt-1">tasks</div>
          </div>
        </button>
      </div>

      {/* 3. FILTER TABS (ALL / PENDING / COMPLETED / URGENT) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Task group filter tabs"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: 'all', label: 'All Tasks', count: counts.all },
              { id: 'pending', label: 'Pending Tasks', count: counts.pending },
              { id: 'completed', label: 'Completed Tasks', count: counts.completed },
              { id: 'urgent', label: 'Urgent Tasks', count: counts.urgent, isUrgent: true },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilterTab(tab.id);
                  if (tab.id === 'completed') {
                    setExpandedGroups((prev) => ({ ...prev, completed: true }));
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? tab.id === 'urgent'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-[#115e38] text-white border-[#115e38] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 shadow-2xs'
                }`}
              >
                {tab.id === 'urgent' && <Flame className="w-3.5 h-3.5" />}
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[11px] font-mono ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-500">
          Showing <span className="font-semibold text-slate-900">{filteredTasks.length}</span> of{' '}
          <span className="font-semibold text-slate-900">{authorizedTasks.length}</span> tasks
        </div>
      </div>

      {/* 4. SEARCH & MULTI-FILTER TOOLBAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          {/* Search by Task Title */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search by task title"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by task title..."
              className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear task title search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter by Employee */}
          <SearchablePicker
            ariaLabel="Filter by employee"
            value={employeeFilter}
            onChange={(val) => setEmployeeFilter(val)}
            options={employees.map((emp) => ({
              value: emp.id,
              label: emp.name,
              code: emp.userId,
              group: emp.role,
              searchText: `${emp.name} ${emp.userId} ${emp.role}`,
            }))}
            emptyOptionLabel="All Employees"
            placeholder="All Employees"
            searchPlaceholder="Search employee..."
            headerLabel="Filter by Employee"
            allowClear
            size="sm"
            className="min-w-[165px]"
          />

          {/* Filter by Department */}
          <select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
          >
            <option value="">All Departments</option>
            {TASK_DEPARTMENTS.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          {/* Filter by Priority */}
          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'All')}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
          >
            <option value="All">All Priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {/* Filter by Status */}
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TaskStatus | 'All')}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
          >
            <option value="All">All Statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Date Range Row + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="task-filter-from-date"
                className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Due From</span>
              </label>
              <input
                id="task-filter-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="task-filter-to-date"
                className="text-[11px] font-semibold text-slate-500 whitespace-nowrap"
              >
                To
              </label>
              <input
                id="task-filter-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#115e38] hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* 5. LOADING STATE OR EMPTY STATE OR GROUPED EXPANDABLE SECTIONS */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Loader2 className="w-6 h-6 text-[#115e38] animate-spin mx-auto mb-2" />
          <div className="text-xs font-semibold text-slate-700">Loading tasks from database...</div>
        </div>
      ) : authorizedTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3 shadow-2xs">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-[#115e38] flex items-center justify-center mx-auto">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-sm font-bold text-slate-900">No tasks created yet</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Start assigning work to ERP staff with due dates, priorities, attachments, and
              chronological comments. Tasks automatically organize into Overdue, Due Today, and
              Upcoming groups.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Task</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleSections.map((section) => {
            const isExpanded = expandedGroups[section.key];
            return (
              <section
                key={section.key}
                ref={(el) => {
                  groupRefs.current[section.key] = el;
                }}
                aria-label={section.title}
                data-testid={`task-group-${section.key}`}
                className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden"
              >
                {/* Expand / Collapse Section Header */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroupExpand(section.key)}
                  className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer border-b ${
                    isExpanded ? section.headerTint : 'bg-white border-transparent hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="shrink-0">{section.icon}</div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-bold text-slate-900 leading-tight">
                          {section.title}
                        </h2>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border ${section.accentBadge}`}
                        >
                          {section.items.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{section.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {section.allowDrag && section.items.length > 1 && isExpanded && (
                      <span className="hidden md:inline text-[10px] font-medium text-slate-400">
                        Drag handle to reorder within group
                      </span>
                    )}
                    <span className="p-1 rounded-md text-slate-500">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Smooth Expand / Collapse Animation Container */}
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    {section.items.length > 0 ? (
                      <div className="p-3.5 space-y-2.5 bg-[#fafbfc]">
                        {section.items.map((task, idx) => {
                          const isUrgent = task.priority === 'Urgent';
                          const isDragging = draggedTaskId === task.id;
                          const isDragTarget = dragOverTaskId === task.id && draggedTaskId !== task.id;
                          const canChangeStatus = canUpdateTaskStatus(currentUser, task);
                          const taskCommentCount = commentCounts.get(task.id) || 0;
                          const taskAttachmentCount = attachmentCounts.get(task.id) || 0;

                          return (
                            <article
                              key={task.id}
                              draggable={section.allowDrag}
                              onDragStart={(e) => section.allowDrag && handleDragStart(e, task.id)}
                              onDragOver={(e) => section.allowDrag && handleDragOverTask(e, task.id)}
                              onDragLeave={() => {
                                if (dragOverTaskId === task.id) setDragOverTaskId(null);
                              }}
                              onDrop={(e) => section.allowDrag && handleDropOnTask(e, task.id)}
                              onDragEnd={handleDragEnd}
                              data-testid={`task-card-${task.id}`}
                              className={`bg-white rounded-xl border p-3.5 transition-all ${
                                isUrgent
                                  ? 'border-rose-200 border-l-4 border-l-rose-500'
                                  : 'border-slate-200'
                              } ${isDragging ? 'opacity-50 scale-[0.99]' : ''} ${
                                isDragTarget
                                  ? 'ring-2 ring-[#115e38] border-[#115e38] bg-emerald-50/30'
                                  : 'hover:border-slate-300 shadow-2xs'
                              }`}
                            >
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                {/* Left: Drag Handle + Title & Meta */}
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                  {section.allowDrag && (
                                    <div className="flex flex-col items-center gap-0.5 pt-0.5 shrink-0">
                                      <span
                                        title="Drag to reorder within this due-date group"
                                        className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing"
                                      >
                                        <GripVertical className="w-4 h-4" />
                                      </span>
                                      {section.items.length > 1 && (
                                        <div className="flex items-center gap-0.5">
                                          <button
                                            type="button"
                                            disabled={idx === 0}
                                            onClick={() =>
                                              idx > 0 &&
                                              onReorderWithinGroup(task.id, section.items[idx - 1].id)
                                            }
                                            aria-label={`Move "${task.title}" up`}
                                            className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                          >
                                            <ArrowUp className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={idx === section.items.length - 1}
                                            onClick={() =>
                                              idx < section.items.length - 1 &&
                                              onReorderWithinGroup(task.id, section.items[idx + 1].id)
                                            }
                                            aria-label={`Move "${task.title}" down`}
                                            className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                          >
                                            <ArrowDown className="w-3 h-3" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedTaskId(task.id)}
                                        className="text-sm font-bold text-slate-900 hover:text-[#115e38] hover:underline text-left cursor-pointer leading-snug"
                                      >
                                        {task.title}
                                      </button>

                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${PRIORITY_BADGE[task.priority]}`}
                                      >
                                        {isUrgent && <Flame className="w-3 h-3" />}
                                        {task.priority}
                                      </span>

                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_BADGE[task.status]}`}
                                      >
                                        {task.status}
                                      </span>
                                    </div>

                                    <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                      {task.description}
                                    </p>

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-[11px] text-slate-500">
                                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                        <User className="w-3.5 h-3.5 text-slate-400" />
                                        {task.assignedEmployeeName}
                                      </span>
                                      <span className="inline-flex items-center gap-1">
                                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                        {task.department}
                                      </span>
                                      <span
                                        className={`inline-flex items-center gap-1 font-mono font-semibold ${
                                          section.key === 'overdue'
                                            ? 'text-rose-700'
                                            : section.key === 'due_today'
                                            ? 'text-amber-700'
                                            : 'text-slate-600'
                                        }`}
                                      >
                                        <Calendar className="w-3.5 h-3.5" />
                                        Due: {task.dueDate}
                                      </span>
                                      {task.completedAt && (
                                        <span className="inline-flex items-center gap-1 font-mono text-[#115e38] font-medium">
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Done: {formatTaskTimestamp(task.completedAt)}
                                        </span>
                                      )}
                                      <span className="inline-flex items-center gap-1">
                                        <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                                        {taskCommentCount}
                                      </span>
                                      {taskAttachmentCount > 0 && (
                                        <span className="inline-flex items-center gap-1">
                                          <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                                          {taskAttachmentCount}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* Right: Quick Status Control & View Details */}
                                <div className="flex items-center gap-2 shrink-0 pl-6 lg:pl-0">
                                  {canChangeStatus && (
                                    <select
                                      aria-label={`Change status for ${task.title}`}
                                      value={task.status}
                                      onChange={(e) =>
                                        handleRequestStatusChange(
                                          task,
                                          e.target.value as TaskStatus
                                        )
                                      }
                                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                                    >
                                      {TASK_STATUSES.map((s) => (
                                        <option key={s} value={s}>
                                          {s}
                                        </option>
                                      ))}
                                    </select>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => setSelectedTaskId(task.id)}
                                    aria-label={`Open details for ${task.title}`}
                                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 hover:text-[#115e38] hover:border-[#115e38]/40 transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    Details
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-6 px-4 text-center text-xs text-slate-400 bg-[#fafbfc]">
                        No tasks in {section.title}
                        {hasActiveFilters ? ' matching your current filters.' : '.'}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT TASK MODAL */}
      <TaskFormModal
        isOpen={formModalOpen}
        mode={formMode}
        initialTask={editingTask}
        existingAttachments={
          editingTask ? getTaskAttachmentsList(attachments, editingTask.id) : []
        }
        employees={employees}
        currentUser={currentUser}
        todayIso={todayIso}
        onClose={() => {
          setFormModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTaskForm}
      />

      {/* TASK DETAILS, COMMENTS & ACTIVITY HISTORY MODAL */}
      <TaskDetailModal
        task={selectedTask}
        comments={selectedTask ? getTaskCommentsChronological(comments, selectedTask.id) : []}
        attachments={selectedTask ? getTaskAttachmentsList(attachments, selectedTask.id) : []}
        activityLogs={
          selectedTask ? getTaskActivityChronological(activityLogs, selectedTask.id) : []
        }
        employees={employees}
        currentUser={currentUser}
        onClose={() => setSelectedTaskId(null)}
        onRequestStatusChange={handleRequestStatusChange}
        onReassignEmployee={(task, nextEmpId) => onReassignTask(task.id, nextEmpId)}
        onAddComment={(task, body) => onAddComment(task.id, body)}
        onAddAttachments={(task, items) => onAddAttachments(task.id, items)}
        onOpenEdit={handleOpenEditModal}
        onRequestDelete={(task) => setConfirmAction({ type: 'delete', task })}
      />

      {/* CONFIRMATION DIALOG FOR IMPORTANT ACTIONS (COMPLETE / DELETE) */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-confirm-dialog-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  confirmAction.type === 'delete'
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-emerald-50 text-[#115e38]'
                }`}
              >
                {confirmAction.type === 'delete' ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3
                  id="task-confirm-dialog-title"
                  className="text-sm font-bold text-slate-900 leading-tight"
                >
                  {confirmAction.type === 'delete'
                    ? 'Delete Task?'
                    : 'Mark Task as Completed?'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {confirmAction.type === 'delete' ? (
                    <>
                      Are you sure you want to permanently delete{' '}
                      <strong className="text-slate-900">"{confirmAction.task.title}"</strong>?
                    </>
                  ) : (
                    <>
                      Confirm completing{' '}
                      <strong className="text-slate-900">"{confirmAction.task.title}"</strong>. The
                      completion timestamp will be recorded, it will be removed from active pending
                      lists, and it will appear in Completed Tasks.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmActionProceed}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer shadow-xs ${
                  confirmAction.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#115e38] hover:bg-[#0d4a2c]'
                }`}
              >
                {confirmAction.type === 'delete' ? 'Confirm Delete' : 'Confirm Complete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
