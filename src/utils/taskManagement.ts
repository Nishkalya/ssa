import { ERPUser, UserRole } from '../types/erp';
import {
  TaskActivityLog,
  TaskAttachment,
  TaskComment,
  TaskDashboardCounts,
  TaskDepartment,
  TaskFilterCriteria,
  TaskFormInput,
  TaskGroupKey,
  TaskNotification,
  TaskNotificationType,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/taskManagement';

/**
 * Business timezone configured for Shobhit Sales Agencies ERP (IST).
 */
export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

export const TASK_DEPARTMENTS: readonly TaskDepartment[] = [
  'Administration',
  'Operations',
  'Sales & Marketing',
  'Accounts & Finance',
  'Inventory & Warehouse',
  'Procurement',
];

export const TASK_PRIORITIES: readonly TaskPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const TASK_STATUSES: readonly TaskStatus[] = [
  'Pending',
  'In Progress',
  'Completed',
  'On Hold',
];

export const MAX_ATTACHMENT_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.csv',
  '.xls',
  '.xlsx',
  '.doc',
  '.docx',
]);

/**
 * Returns YYYY-MM-DD for the provided instant in the configured business timezone.
 */
export function getBusinessTodayIso(
  now: Date = new Date(),
  timeZone: string = BUSINESS_TIMEZONE
): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC ISO date if Intl timezone is unavailable
  }
  return now.toISOString().slice(0, 10);
}

/**
 * Maps an existing ERP user role to a default department.
 */
export function inferDepartmentFromRole(role: UserRole): TaskDepartment {
  switch (role) {
    case 'Admin':
      return 'Administration';
    case 'Accountant':
      return 'Accounts & Finance';
    case 'Sales Executive':
      return 'Sales & Marketing';
    case 'Inventory Head':
      return 'Inventory & Warehouse';
    case 'Manager':
      return 'Operations';
    default:
      return 'Operations';
  }
}

/**
 * Classifies a task into its strict due-date bucket using business timezone "today".
 * - Completed tasks ALWAYS return 'completed' and NEVER appear in active overdue/today/upcoming lists.
 * - Overdue: dueDate < todayIso && status !== 'Completed'
 * - Due Today: dueDate === todayIso && status !== 'Completed'
 * - Upcoming: dueDate > todayIso && status !== 'Completed'
 */
export function classifyTaskGroup(
  task: Pick<TaskRecord, 'dueDate' | 'status'>,
  todayIso: string
): TaskGroupKey {
  if (task.status === 'Completed') return 'completed';
  if (task.dueDate < todayIso) return 'overdue';
  if (task.dueDate === todayIso) return 'due_today';
  return 'upcoming';
}

/**
 * Role & Permission Checks
 */
export function isAdminUser(user: ERPUser): boolean {
  return user.role === 'Admin';
}

export function canViewTask(user: ERPUser, task: TaskRecord): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  const modPerm = user.permissions?.['reminder-tasks'];
  if (modPerm && modPerm.canRead === false) return false;
  return task.assignedEmployeeId === user.id || task.createdById === user.id;
}

export function canCreateTask(user: ERPUser): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  const modPerm = user.permissions?.['reminder-tasks'];
  return Boolean(modPerm?.canCreate);
}

export function canEditTaskDetails(user: ERPUser, task: TaskRecord): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  const modPerm = user.permissions?.['reminder-tasks'];
  if (!modPerm) return task.createdById === user.id;
  return Boolean(modPerm.canEdit) && (task.assignedEmployeeId === user.id || task.createdById === user.id);
}

export function canReassignTask(user: ERPUser): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  return Boolean(user.permissions?.['reminder-tasks']?.canApprove);
}

export function canUpdateTaskStatus(user: ERPUser, task: TaskRecord): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  const modPerm = user.permissions?.['reminder-tasks'];
  if (modPerm && modPerm.canEdit === false) return false;
  return task.assignedEmployeeId === user.id || task.createdById === user.id;
}

export function canDeleteTask(user: ERPUser): boolean {
  if (isAdminUser(user)) return true;
  if (user.status !== 'Active') return false;
  return Boolean(user.permissions?.['reminder-tasks']?.canDelete);
}

export function canCommentOnTask(user: ERPUser, task: TaskRecord): boolean {
  return canViewTask(user, task);
}

export function getAuthorizedTasks(tasks: TaskRecord[], currentUser: ERPUser): TaskRecord[] {
  return tasks.filter((task) => canViewTask(currentUser, task));
}

/**
 * Form Validation
 */
export function validateTaskForm(
  input: TaskFormInput,
  employees: ERPUser[]
): { valid: boolean; error?: string } {
  if (!input.title || !input.title.trim()) {
    return { valid: false, error: 'Task Title is required.' };
  }
  if (input.title.trim().length < 3) {
    return { valid: false, error: 'Task Title must be at least 3 characters.' };
  }
  if (!input.description || !input.description.trim()) {
    return { valid: false, error: 'Task Description is required.' };
  }
  if (!input.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) {
    return { valid: false, error: 'Valid Start Date is required.' };
  }
  if (!input.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
    return { valid: false, error: 'Valid Due Date is required.' };
  }
  if (input.dueDate < input.startDate) {
    return { valid: false, error: 'Due Date cannot be earlier than Start Date.' };
  }
  if (!TASK_PRIORITIES.includes(input.priority)) {
    return { valid: false, error: 'Please select a valid Priority level.' };
  }
  const assignee = employees.find((e) => e.id === input.assignedEmployeeId);
  if (!assignee) {
    return { valid: false, error: 'Please assign the task to an existing employee.' };
  }
  if (!TASK_DEPARTMENTS.includes(input.department)) {
    return { valid: false, error: 'Please select a valid Department.' };
  }
  return { valid: true };
}

/**
 * Validates an uploaded attachment against size and safe MIME/extension allowlists.
 */
export function validateAttachmentFile(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; error?: string } {
  const cleanName = (file.name || '').trim();
  if (!cleanName) {
    return { valid: false, error: 'Attachment file name is missing.' };
  }
  const lower = cleanName.toLowerCase();
  const extMatch = lower.match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';

  if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file type "${cleanName}". Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, XLS/XLSX, DOC/DOCX.`,
    };
  }
  if (file.type && !ALLOWED_ATTACHMENT_MIMES.has(file.type)) {
    return {
      valid: false,
      error: `File "${cleanName}" has disallowed MIME type (${file.type}).`,
    };
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return {
      valid: false,
      error: `File "${cleanName}" exceeds the 2 MB attachment limit.`,
    };
  }
  return { valid: true };
}

/**
 * Checks whether an attachment download/preview URL is safe (blocks javascript:, text/html, etc.).
 */
export function isSafeAttachmentUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://')) return true;
  if (trimmed.startsWith('data:')) {
    const semiIdx = trimmed.indexOf(';');
    if (semiIdx === -1) return false;
    const mime = trimmed.slice(5, semiIdx).toLowerCase();
    return ALLOWED_ATTACHMENT_MIMES.has(mime);
  }
  return false;
}

/**
 * Calculates live summary tab & filter tab counts from authorized tasks.
 */
export function calculateTaskCounts(
  tasks: TaskRecord[],
  todayIso: string
): TaskDashboardCounts {
  let overdue = 0;
  let dueToday = 0;
  let upcoming = 0;
  let pending = 0;
  let completed = 0;
  let urgent = 0;

  for (const task of tasks) {
    const group = classifyTaskGroup(task, todayIso);
    if (group === 'overdue') overdue += 1;
    else if (group === 'due_today') dueToday += 1;
    else if (group === 'upcoming') upcoming += 1;

    if (task.status === 'Completed') {
      completed += 1;
    } else {
      pending += 1;
    }

    if (task.priority === 'Urgent') {
      urgent += 1;
    }
  }

  return {
    overdue,
    dueToday,
    upcoming,
    all: tasks.length,
    pending,
    completed,
    urgent,
  };
}

/**
 * Filters tasks by filter tab, title search, employee, department, priority, status, and due-date range.
 */
export function filterTasks(
  tasks: TaskRecord[],
  criteria: TaskFilterCriteria
): TaskRecord[] {
  const q = criteria.searchQuery.trim().toLowerCase();

  return tasks.filter((task) => {
    if (criteria.filterTab === 'pending' && task.status === 'Completed') return false;
    if (criteria.filterTab === 'completed' && task.status !== 'Completed') return false;
    if (criteria.filterTab === 'urgent' && task.priority !== 'Urgent') return false;

    if (criteria.employeeId && task.assignedEmployeeId !== criteria.employeeId) return false;
    if (criteria.department && task.department !== criteria.department) return false;
    if (criteria.priority !== 'All' && task.priority !== criteria.priority) return false;
    if (criteria.status !== 'All' && task.status !== criteria.status) return false;
    if (criteria.fromDate && task.dueDate < criteria.fromDate) return false;
    if (criteria.toDate && task.dueDate > criteria.toDate) return false;

    if (q) {
      const hay = `${task.title} ${task.description} ${task.assignedEmployeeName} ${task.department}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

/**
 * Groups tasks strictly by due-date classification and sorts within each group by manual sortOrder, then dueDate.
 */
export function groupAndSortTasks(
  tasks: TaskRecord[],
  todayIso: string
): Record<TaskGroupKey, TaskRecord[]> {
  const buckets: Record<TaskGroupKey, TaskRecord[]> = {
    overdue: [],
    due_today: [],
    upcoming: [],
    completed: [],
  };

  for (const task of tasks) {
    const group = classifyTaskGroup(task, todayIso);
    buckets[group].push(task);
  }

  const compareWithinGroup = (a: TaskRecord, b: TaskRecord): number => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.createdAt.localeCompare(b.createdAt);
  };

  buckets.overdue.sort(compareWithinGroup);
  buckets.due_today.sort(compareWithinGroup);
  buckets.upcoming.sort(compareWithinGroup);
  buckets.completed.sort((a, b) =>
    (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt)
  );

  return buckets;
}

/**
 * Reorders tasks strictly within the same due-date group.
 * Returns { ok: false } if draggedTask and targetTask belong to different due-date groups
 * so manual sorting NEVER overrides actual due-date classification.
 */
export function reorderTasksWithinGroup(
  allTasks: TaskRecord[],
  draggedTaskId: string,
  targetTaskId: string,
  todayIso: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; tasks: TaskRecord[]; error?: string } {
  if (draggedTaskId === targetTaskId) {
    return { ok: true, tasks: allTasks };
  }

  const dragged = allTasks.find((t) => t.id === draggedTaskId);
  const target = allTasks.find((t) => t.id === targetTaskId);
  if (!dragged || !target) {
    return { ok: false, tasks: allTasks, error: 'Task not found for reordering.' };
  }

  const draggedGroup = classifyTaskGroup(dragged, todayIso);
  const targetGroup = classifyTaskGroup(target, todayIso);
  if (draggedGroup !== targetGroup) {
    return {
      ok: false,
      tasks: allTasks,
      error:
        'Manual sorting only reorders tasks within the same due-date group. Edit the Due Date to move a task across groups.',
    };
  }

  const grouped = groupAndSortTasks(allTasks, todayIso)[draggedGroup];
  const fromIdx = grouped.findIndex((t) => t.id === draggedTaskId);
  const toIdx = grouped.findIndex((t) => t.id === targetTaskId);
  if (fromIdx === -1 || toIdx === -1) {
    return { ok: false, tasks: allTasks };
  }

  const reorderedGroup = [...grouped];
  const [moved] = reorderedGroup.splice(fromIdx, 1);
  reorderedGroup.splice(toIdx, 0, moved);

  const orderMap = new Map<string, number>();
  reorderedGroup.forEach((task, index) => {
    orderMap.set(task.id, (index + 1) * 10);
  });

  const updatedTasks = allTasks.map((task) => {
    const nextOrder = orderMap.get(task.id);
    if (nextOrder === undefined) return task;
    return {
      ...task,
      sortOrder: nextOrder,
      updatedAt: task.id === draggedTaskId ? nowIso : task.updatedAt,
    };
  });

  return { ok: true, tasks: updatedTasks };
}

/**
 * Creates a new task, its initial activity log, and its assignment notification.
 */
export function createTaskWithAudit(
  existingTasks: TaskRecord[],
  input: TaskFormInput,
  assignee: ERPUser,
  creator: ERPUser,
  todayIso: string,
  nowIso: string = new Date().toISOString()
): {
  task: TaskRecord;
  activityLog: TaskActivityLog;
  notification: TaskNotification;
} {
  const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const targetGroup = classifyTaskGroup({ dueDate: input.dueDate, status: 'Pending' }, todayIso);
  const sameGroupTasks = existingTasks.filter((t) => classifyTaskGroup(t, todayIso) === targetGroup);
  const maxOrder = sameGroupTasks.reduce((max, t) => Math.max(max, t.sortOrder), 0);

  const task: TaskRecord = {
    id,
    title: input.title.trim(),
    description: input.description.trim(),
    startDate: input.startDate,
    dueDate: input.dueDate,
    priority: input.priority,
    status: 'Pending',
    assignedEmployeeId: assignee.id,
    assignedEmployeeName: assignee.name,
    department: input.department,
    createdById: creator.id,
    createdByName: creator.name,
    sortOrder: maxOrder + 10,
    completedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const activityLog: TaskActivityLog = {
    id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: id,
    actorId: creator.id,
    actorName: creator.name,
    action: 'Task Created',
    details: `Created task "${task.title}" (${task.priority} priority) assigned to ${assignee.name} (${task.department}), due ${task.dueDate}.`,
    createdAt: nowIso,
  };

  const notification: TaskNotification = {
    id: `tnotif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: id,
    recipientUserId: assignee.id,
    type: 'task_assigned',
    title: 'New Task Assigned',
    message: `${creator.name} assigned "${task.title}" (${task.priority}) to ${assignee.name}. Due ${task.dueDate}.`,
    dedupeKey: `task_assigned:${id}:${assignee.id}`,
    isRead: false,
    createdAt: nowIso,
  };

  return { task, activityLog, notification };
}

/**
 * Updates a task's status with completion timestamp, immutable activity log, and completion notification.
 */
export function transitionTaskStatus(
  task: TaskRecord,
  nextStatus: TaskStatus,
  actor: ERPUser,
  nowIso: string = new Date().toISOString()
): {
  updatedTask: TaskRecord;
  activityLog: TaskActivityLog;
  notification: TaskNotification | null;
} {
  const completedAt =
    nextStatus === 'Completed'
      ? task.completedAt || nowIso
      : null;

  const updatedTask: TaskRecord = {
    ...task,
    status: nextStatus,
    completedAt,
    updatedAt: nowIso,
  };

  const activityLog: TaskActivityLog = {
    id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: task.id,
    actorId: actor.id,
    actorName: actor.name,
    action: 'Status Updated',
    details: `Changed status from ${task.status} to ${nextStatus}.${
      nextStatus === 'Completed' ? ` Completed on ${getBusinessTodayIso(new Date(nowIso))}.` : ''
    }`,
    createdAt: nowIso,
  };

  const notification: TaskNotification | null =
    nextStatus === 'Completed' && task.status !== 'Completed'
      ? {
          id: `tnotif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          taskId: task.id,
          recipientUserId: task.createdById,
          type: 'task_completed',
          title: 'Task Completed',
          message: `${actor.name} marked "${task.title}" as Completed.`,
          dedupeKey: `task_completed:${task.id}:${completedAt}`,
          isRead: false,
          createdAt: nowIso,
        }
      : null;

  return { updatedTask, activityLog, notification };
}

/**
 * Appends a comment chronologically without overwriting previous comments, plus audit log & notification.
 */
export function appendTaskComment(
  existingComments: TaskComment[],
  task: TaskRecord,
  body: string,
  author: ERPUser,
  nowIso: string = new Date().toISOString()
): {
  comments: TaskComment[];
  comment: TaskComment;
  activityLog: TaskActivityLog;
  notification: TaskNotification;
} {
  const cleanBody = body.trim();
  const comment: TaskComment = {
    id: `tcmt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: task.id,
    authorId: author.id,
    authorName: author.name,
    authorRole: author.role,
    body: cleanBody,
    createdAt: nowIso,
  };

  const comments = [...existingComments, comment];

  const activityLog: TaskActivityLog = {
    id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: task.id,
    actorId: author.id,
    actorName: author.name,
    action: 'Comment Added',
    details: `${author.name} commented: "${cleanBody.slice(0, 90)}${cleanBody.length > 90 ? '…' : ''}"`,
    createdAt: nowIso,
  };

  const recipientUserId =
    author.id === task.assignedEmployeeId ? task.createdById : task.assignedEmployeeId;

  const notification: TaskNotification = {
    id: `tnotif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    taskId: task.id,
    recipientUserId,
    type: 'new_comment',
    title: 'New Comment',
    message: `${author.name} commented on "${task.title}": "${cleanBody.slice(0, 70)}${cleanBody.length > 70 ? '…' : ''}"`,
    dedupeKey: `new_comment:${comment.id}`,
    isRead: false,
    createdAt: nowIso,
  };

  return { comments, comment, activityLog, notification };
}

/**
 * Merges incoming notifications while strictly preventing duplicates via `dedupeKey`.
 */
export function mergeDeduplicatedNotifications(
  existing: TaskNotification[],
  incoming: TaskNotification[]
): TaskNotification[] {
  if (incoming.length === 0) return existing;
  const seenKeys = new Set(existing.map((n) => n.dedupeKey));
  const additions: TaskNotification[] = [];

  for (const item of incoming) {
    if (!seenKeys.has(item.dedupeKey)) {
      seenKeys.add(item.dedupeKey);
      additions.push(item);
    }
  }

  if (additions.length === 0) return existing;
  return [...additions, ...existing].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Evaluates active tasks against today's business date and generates deduplicated
 * Due Today and Overdue notifications (completed tasks are excluded).
 */
export function generateDueDateNotifications(
  tasks: TaskRecord[],
  existingNotifications: TaskNotification[],
  todayIso: string,
  nowIso: string = new Date().toISOString()
): TaskNotification[] {
  const candidates: TaskNotification[] = [];

  for (const task of tasks) {
    const group = classifyTaskGroup(task, todayIso);
    if (group === 'overdue') {
      candidates.push({
        id: `tnotif-od-${task.id}-${todayIso}`,
        taskId: task.id,
        recipientUserId: task.assignedEmployeeId,
        type: 'overdue',
        title: 'Overdue Task',
        message: `"${task.title}" assigned to ${task.assignedEmployeeName} was due on ${task.dueDate}.`,
        dedupeKey: `overdue:${task.id}:${todayIso}`,
        isRead: false,
        createdAt: nowIso,
      });
    } else if (group === 'due_today') {
      candidates.push({
        id: `tnotif-dt-${task.id}-${todayIso}`,
        taskId: task.id,
        recipientUserId: task.assignedEmployeeId,
        type: 'due_today',
        title: 'Due Today Reminder',
        message: `"${task.title}" assigned to ${task.assignedEmployeeName} is due today (${task.dueDate}).`,
        dedupeKey: `due_today:${task.id}:${todayIso}`,
        isRead: false,
        createdAt: nowIso,
      });
    }
  }

  return mergeDeduplicatedNotifications(existingNotifications, candidates);
}

/**
 * Formats an ISO timestamp in the business timezone for readable display.
 */
export function formatTaskTimestamp(
  iso: string | null | undefined,
  timeZone: string = BUSINESS_TIMEZONE
): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(parsed));
  } catch {
    return iso;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getNotificationBadgeMeta(type: TaskNotificationType): {
  label: string;
  badgeClass: string;
} {
  switch (type) {
    case 'overdue':
      return { label: 'Overdue', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'due_today':
      return { label: 'Due Today', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'task_completed':
      return { label: 'Completed', badgeClass: 'bg-emerald-50 text-[#115e38] border-emerald-200' };
    case 'new_comment':
      return { label: 'Comment', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' };
    default:
      return { label: 'Assigned', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export function getTaskCommentsChronological(
  comments: TaskComment[],
  taskId: string
): TaskComment[] {
  return comments
    .filter((c) => c.taskId === taskId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function getTaskActivityChronological(
  logs: TaskActivityLog[],
  taskId: string
): TaskActivityLog[] {
  return logs
    .filter((l) => l.taskId === taskId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function getTaskAttachmentsList(
  attachments: TaskAttachment[],
  taskId: string
): TaskAttachment[] {
  return attachments
    .filter((a) => a.taskId === taskId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
