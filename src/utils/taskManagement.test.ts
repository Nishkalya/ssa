import test from 'node:test';
import assert from 'node:assert/strict';
import { ERPUser } from '../types/erp';
import {
  getBusinessTodayIso,
  classifyTaskGroup,
  calculateTaskCounts,
  filterTasks,
  groupAndSortTasks,
  reorderTasksWithinGroup,
  createTaskWithAudit,
  transitionTaskStatus,
  appendTaskComment,
  generateDueDateNotifications,
  mergeDeduplicatedNotifications,
  validateTaskForm,
  validateAttachmentFile,
  isSafeAttachmentUrl,
  canViewTask,
  canCreateTask,
  canReassignTask,
  canUpdateTaskStatus,
  canDeleteTask,
  getAuthorizedTasks,
  getTaskCommentsChronological,
} from './taskManagement';

const TODAY_ISO = '2026-12-10';
const YESTERDAY_ISO = '2026-12-09';
const TWO_DAYS_AGO_ISO = '2026-12-08';
const TOMORROW_ISO = '2026-12-11';
const NEXT_WEEK_ISO = '2026-12-17';

const ADMIN_USER: ERPUser = {
  id: 'user-1',
  name: 'Vishal',
  userId: 'Vishal',
  role: 'Admin',
  status: 'Active',
  isCurrentUser: true,
};

const STAFF_USER: ERPUser = {
  id: 'user-3',
  name: 'Rohan Sharma',
  userId: 'rohan',
  role: 'Staff',
  status: 'Active',
  isCurrentUser: false,
  permissions: {
    'reminder-tasks': {
      canRead: true,
      canCreate: false,
      canEdit: true,
      canDelete: false,
      canApprove: false,
    },
  },
};

const READONLY_USER: ERPUser = {
  id: 'user-4',
  name: 'Neha Verma',
  userId: 'neha',
  role: 'Accountant',
  status: 'Active',
  isCurrentUser: false,
  permissions: {
    'reminder-tasks': {
      canRead: true,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canApprove: false,
    },
  },
};

const EMPLOYEES: ERPUser[] = [ADMIN_USER, STAFF_USER, READONLY_USER];

test('getBusinessTodayIso formats dates using Asia/Kolkata business timezone', () => {
  // 2026-12-10T19:00:00Z is 2026-12-11 00:30 IST
  const lateUtc = new Date('2026-12-10T19:00:00.000Z');
  assert.equal(getBusinessTodayIso(lateUtc, 'Asia/Kolkata'), '2026-12-11');
  assert.equal(getBusinessTodayIso(lateUtc, 'UTC'), '2026-12-10');
});

test('classifyTaskGroup and calculateTaskCounts enforce due-date & completion rules', () => {
  const t1 = createTaskWithAudit(
    [],
    {
      title: 'Overdue GST follow-up',
      description: 'Verify GSTR-1 invoice matching',
      startDate: TWO_DAYS_AGO_ISO,
      dueDate: YESTERDAY_ISO,
      priority: 'Urgent',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Accounts & Finance',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-08T09:00:00.000Z'
  ).task;

  const t2 = createTaskWithAudit(
    [t1],
    {
      title: 'Today dispatch audit',
      description: 'Check dispatch challans',
      startDate: TODAY_ISO,
      dueDate: TODAY_ISO,
      priority: 'High',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Operations',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-10T06:00:00.000Z'
  ).task;

  const t3 = createTaskWithAudit(
    [t1, t2],
    {
      title: 'Upcoming vendor negotiation',
      description: 'Review Q1 pricing sheets',
      startDate: TODAY_ISO,
      dueDate: NEXT_WEEK_ISO,
      priority: 'Medium',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Procurement',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-10T06:30:00.000Z'
  ).task;

  assert.equal(classifyTaskGroup(t1, TODAY_ISO), 'overdue');
  assert.equal(classifyTaskGroup(t2, TODAY_ISO), 'due_today');
  assert.equal(classifyTaskGroup(t3, TODAY_ISO), 'upcoming');

  const countsBefore = calculateTaskCounts([t1, t2, t3], TODAY_ISO);
  assert.deepEqual(countsBefore, {
    overdue: 1,
    dueToday: 1,
    upcoming: 1,
    all: 3,
    pending: 3,
    completed: 0,
    urgent: 1,
  });

  // Completing an overdue task MUST immediately remove it from overdue and record completedAt
  const { updatedTask: completedT1, activityLog, notification } = transitionTaskStatus(
    t1,
    'Completed',
    STAFF_USER,
    '2026-12-10T11:00:00.000Z'
  );
  assert.equal(completedT1.status, 'Completed');
  assert.equal(completedT1.completedAt, '2026-12-10T11:00:00.000Z');
  assert.equal(classifyTaskGroup(completedT1, TODAY_ISO), 'completed');
  assert.equal(activityLog.action, 'Status Updated');
  assert.equal(notification?.type, 'task_completed');

  const countsAfter = calculateTaskCounts([completedT1, t2, t3], TODAY_ISO);
  assert.deepEqual(countsAfter, {
    overdue: 0,
    dueToday: 1,
    upcoming: 1,
    all: 3,
    pending: 2,
    completed: 1,
    urgent: 1,
  });
});

test('reorderTasksWithinGroup allows intra-group drag sorting and blocks cross-group override', () => {
  const ov1 = createTaskWithAudit(
    [],
    {
      title: 'Overdue Task A',
      description: 'First overdue task',
      startDate: TWO_DAYS_AGO_ISO,
      dueDate: TWO_DAYS_AGO_ISO,
      priority: 'Urgent',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Operations',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-08T08:00:00.000Z'
  ).task;

  const ov2 = createTaskWithAudit(
    [ov1],
    {
      title: 'Overdue Task B',
      description: 'Second overdue task',
      startDate: TWO_DAYS_AGO_ISO,
      dueDate: YESTERDAY_ISO,
      priority: 'High',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Operations',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-08T09:00:00.000Z'
  ).task;

  const up1 = createTaskWithAudit(
    [ov1, ov2],
    {
      title: 'Upcoming Task C',
      description: 'Future task',
      startDate: TODAY_ISO,
      dueDate: TOMORROW_ISO,
      priority: 'Low',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Operations',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-10T09:00:00.000Z'
  ).task;

  // Cross-group drag MUST be rejected
  const crossAttempt = reorderTasksWithinGroup([ov1, ov2, up1], ov1.id, up1.id, TODAY_ISO);
  assert.equal(crossAttempt.ok, false);
  assert.match(crossAttempt.error || '', /same due-date group/i);

  // Intra-group drag reorders ov2 before ov1 while keeping both in overdue
  const sameAttempt = reorderTasksWithinGroup([ov1, ov2, up1], ov2.id, ov1.id, TODAY_ISO);
  assert.equal(sameAttempt.ok, true);
  const grouped = groupAndSortTasks(sameAttempt.tasks, TODAY_ISO);
  assert.deepEqual(
    grouped.overdue.map((t) => t.id),
    [ov2.id, ov1.id]
  );
  assert.equal(grouped.upcoming.length, 1);
});

test('appendTaskComment preserves full chronological history without overwriting previous comments', () => {
  const task = createTaskWithAudit(
    [],
    {
      title: 'Reconcile monthly stock',
      description: 'Count kraft board pallets',
      startDate: TODAY_ISO,
      dueDate: TODAY_ISO,
      priority: 'High',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Inventory & Warehouse',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-10T08:00:00.000Z'
  ).task;

  const first = appendTaskComment(
    [],
    task,
    'Started counting bay A',
    STAFF_USER,
    '2026-12-10T09:00:00.000Z'
  );
  const second = appendTaskComment(
    first.comments,
    task,
    'Please share discrepancy sheet once done',
    ADMIN_USER,
    '2026-12-10T09:30:00.000Z'
  );

  const ordered = getTaskCommentsChronological(second.comments, task.id);
  assert.equal(ordered.length, 2);
  assert.equal(ordered[0].body, 'Started counting bay A');
  assert.equal(ordered[0].authorName, 'Rohan Sharma');
  assert.equal(ordered[1].body, 'Please share discrepancy sheet once done');
  assert.equal(ordered[1].authorName, 'Vishal');
  assert.equal(second.notification.type, 'new_comment');
});

test('generateDueDateNotifications deduplicates Overdue and Due Today reminders across repeated runs', () => {
  const { task: overdueTask, notification: assignedNotif } = createTaskWithAudit(
    [],
    {
      title: 'Overdue invoice collection',
      description: 'Call client for payment',
      startDate: TWO_DAYS_AGO_ISO,
      dueDate: YESTERDAY_ISO,
      priority: 'Urgent',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Accounts & Finance',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-08T08:00:00.000Z'
  );

  const { task: todayTask } = createTaskWithAudit(
    [overdueTask],
    {
      title: 'Dispatch confirmation',
      description: 'Send LR copy',
      startDate: TODAY_ISO,
      dueDate: TODAY_ISO,
      priority: 'Medium',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Operations',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO,
    '2026-12-10T08:00:00.000Z'
  );

  const firstPass = generateDueDateNotifications(
    [overdueTask, todayTask],
    [assignedNotif],
    TODAY_ISO,
    '2026-12-10T09:00:00.000Z'
  );
  assert.equal(firstPass.length, 3); // assigned + overdue + due_today

  // Running again on same day must NOT add duplicates
  const secondPass = generateDueDateNotifications(
    [overdueTask, todayTask],
    firstPass,
    TODAY_ISO,
    '2026-12-10T10:00:00.000Z'
  );
  assert.equal(secondPass.length, 3);

  // Merging duplicate assignment notification must also be ignored
  const merged = mergeDeduplicatedNotifications(secondPass, [assignedNotif]);
  assert.equal(merged.length, 3);
});

test('RBAC permissions restrict employees to authorized tasks while Admin has full access', () => {
  const staffTask = createTaskWithAudit(
    [],
    {
      title: 'Staff assigned task',
      description: 'Pack rolls',
      startDate: TODAY_ISO,
      dueDate: TOMORROW_ISO,
      priority: 'Medium',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Operations',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO
  ).task;

  const adminOnlyTask = createTaskWithAudit(
    [staffTask],
    {
      title: 'Admin confidential audit',
      description: 'Review quarterly margins',
      startDate: TODAY_ISO,
      dueDate: TOMORROW_ISO,
      priority: 'High',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Administration',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO
  ).task;

  assert.equal(canCreateTask(ADMIN_USER), true);
  assert.equal(canCreateTask(STAFF_USER), false);
  assert.equal(canReassignTask(ADMIN_USER), true);
  assert.equal(canReassignTask(STAFF_USER), false);
  assert.equal(canDeleteTask(ADMIN_USER), true);
  assert.equal(canDeleteTask(STAFF_USER), false);

  assert.equal(getAuthorizedTasks([staffTask, adminOnlyTask], ADMIN_USER).length, 2);
  assert.equal(getAuthorizedTasks([staffTask, adminOnlyTask], STAFF_USER).length, 1);
  assert.equal(canViewTask(STAFF_USER, staffTask), true);
  assert.equal(canViewTask(STAFF_USER, adminOnlyTask), false);
  assert.equal(canUpdateTaskStatus(STAFF_USER, staffTask), true);
  assert.equal(canUpdateTaskStatus(READONLY_USER, staffTask), false);
});

test('validateTaskForm, attachment safety, and multi-filter search work accurately', () => {
  assert.equal(
    validateTaskForm(
      {
        title: '',
        description: 'Desc',
        startDate: TODAY_ISO,
        dueDate: TODAY_ISO,
        priority: 'Medium',
        assignedEmployeeId: ADMIN_USER.id,
        department: 'Operations',
      },
      EMPLOYEES
    ).valid,
    false
  );

  assert.equal(
    validateTaskForm(
      {
        title: 'Valid title',
        description: 'Desc',
        startDate: TOMORROW_ISO,
        dueDate: TODAY_ISO,
        priority: 'Medium',
        assignedEmployeeId: ADMIN_USER.id,
        department: 'Operations',
      },
      EMPLOYEES
    ).valid,
    false
  );

  assert.equal(
    validateAttachmentFile({ name: 'report.pdf', size: 1024, type: 'application/pdf' }).valid,
    true
  );
  assert.equal(
    validateAttachmentFile({ name: 'payload.html', size: 200, type: 'text/html' }).valid,
    false
  );
  assert.equal(isSafeAttachmentUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAttachmentUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeAttachmentUrl('data:application/pdf;base64,JVBERi0='), true);

  const taskA = createTaskWithAudit(
    [],
    {
      title: 'GST Filing Check',
      description: 'Monthly tax check',
      startDate: TODAY_ISO,
      dueDate: TODAY_ISO,
      priority: 'Urgent',
      assignedEmployeeId: STAFF_USER.id,
      department: 'Accounts & Finance',
    },
    STAFF_USER,
    ADMIN_USER,
    TODAY_ISO
  ).task;

  const taskB = createTaskWithAudit(
    [taskA],
    {
      title: 'Warehouse Racking Plan',
      description: 'Bay B layout',
      startDate: TODAY_ISO,
      dueDate: NEXT_WEEK_ISO,
      priority: 'Low',
      assignedEmployeeId: ADMIN_USER.id,
      department: 'Inventory & Warehouse',
    },
    ADMIN_USER,
    ADMIN_USER,
    TODAY_ISO
  ).task;

  const filtered = filterTasks([taskA, taskB], {
    filterTab: 'urgent',
    searchQuery: 'gst',
    employeeId: STAFF_USER.id,
    department: 'Accounts & Finance',
    priority: 'Urgent',
    status: 'Pending',
    fromDate: TODAY_ISO,
    toDate: TODAY_ISO,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, taskA.id);
});
