export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'On Hold';

export type TaskGroupKey = 'overdue' | 'due_today' | 'upcoming' | 'completed';

export type TaskSummaryTab = 'overdue' | 'due_today' | 'upcoming';

export type TaskFilterTab = 'all' | 'pending' | 'completed' | 'urgent';

export type TaskDepartment =
  | 'Administration'
  | 'Operations'
  | 'Sales & Marketing'
  | 'Accounts & Finance'
  | 'Inventory & Warehouse'
  | 'Procurement';

export type TaskNotificationType =
  | 'task_assigned'
  | 'due_today'
  | 'overdue'
  | 'task_completed'
  | 'new_comment';

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD in business timezone
  dueDate: string; // YYYY-MM-DD in business timezone
  priority: TaskPriority;
  status: TaskStatus;
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  department: TaskDepartment;
  createdById: string;
  createdByName: string;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
}

export interface TaskAttachment {
  id: string;
  taskId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  dataUrl: string;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
}

export interface TaskActivityLog {
  id: string;
  taskId: string;
  actorId: string;
  actorName: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface TaskNotification {
  id: string;
  taskId: string;
  recipientUserId: string;
  type: TaskNotificationType;
  title: string;
  message: string;
  dedupeKey: string;
  isRead: boolean;
  createdAt: string;
}

export interface TaskFormInput {
  title: string;
  description: string;
  startDate: string;
  dueDate: string;
  priority: TaskPriority;
  assignedEmployeeId: string;
  department: TaskDepartment;
}

export interface TaskFilterCriteria {
  filterTab: TaskFilterTab;
  searchQuery: string;
  employeeId: string;
  department: string;
  priority: TaskPriority | 'All';
  status: TaskStatus | 'All';
  fromDate: string;
  toDate: string;
}

export interface TaskDashboardCounts {
  overdue: number;
  dueToday: number;
  upcoming: number;
  all: number;
  pending: number;
  completed: number;
  urgent: number;
}
