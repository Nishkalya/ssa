import React, { useState, useRef } from 'react';
import {
  X,
  Calendar,
  User,
  Building2,
  Clock,
  CheckCircle2,
  MessageSquare,
  History,
  Paperclip,
  Download,
  Send,
  Pencil,
  Trash2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import { SearchablePicker } from './SearchablePicker';
import {
  TaskActivityLog,
  TaskAttachment,
  TaskComment,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../types/taskManagement';
import {
  TASK_STATUSES,
  canCommentOnTask,
  canDeleteTask,
  canEditTaskDetails,
  canReassignTask,
  canUpdateTaskStatus,
  formatFileSize,
  formatTaskTimestamp,
  isSafeAttachmentUrl,
  validateAttachmentFile,
} from '../utils/taskManagement';
import { StagedAttachment } from './TaskFormModal';

interface TaskDetailModalProps {
  task: TaskRecord | null;
  comments: TaskComment[];
  attachments: TaskAttachment[];
  activityLogs: TaskActivityLog[];
  employees: ERPUser[];
  currentUser: ERPUser;
  onClose: () => void;
  onRequestStatusChange: (task: TaskRecord, nextStatus: TaskStatus) => void;
  onReassignEmployee: (task: TaskRecord, nextEmployeeId: string) => void;
  onAddComment: (task: TaskRecord, body: string) => void;
  onAddAttachments: (task: TaskRecord, items: StagedAttachment[]) => void;
  onOpenEdit: (task: TaskRecord) => void;
  onRequestDelete: (task: TaskRecord) => void;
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

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({
  task,
  comments,
  attachments,
  activityLogs,
  employees,
  currentUser,
  onClose,
  onRequestStatusChange,
  onReassignEmployee,
  onAddComment,
  onAddAttachments,
  onOpenEdit,
  onRequestDelete,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'comments' | 'activity'>('comments');
  const [commentBody, setCommentBody] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!task) return null;

  const canChangeStatus = canUpdateTaskStatus(currentUser, task);
  const canReassign = canReassignTask(currentUser);
  const canEdit = canEditTaskDetails(currentUser, task);
  const canDelete = canDeleteTask(currentUser);
  const canComment = canCommentOnTask(currentUser, task);

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) {
      setCommentError('Please enter a comment before posting.');
      return;
    }
    onAddComment(task, commentBody.trim());
    setCommentBody('');
    setCommentError(null);
  };

  const handleUploadAttachments = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);

    const added: StagedAttachment[] = [];
    for (const file of Array.from(files)) {
      const check = validateAttachmentFile({
        name: file.name,
        size: file.size,
        type: file.type,
      });
      if (!check.valid) {
        setUploadError(check.error || 'Unsupported file.');
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        added.push({
          id: `tatt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || 'application/octet-stream',
          dataUrl,
        });
      } catch {
        setUploadError(`Could not read ${file.name}.`);
      }
    }

    if (added.length > 0) {
      onAddAttachments(task, added);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-detail-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${PRIORITY_BADGE[task.priority]}`}
              >
                {task.priority} Priority
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE[task.status]}`}
              >
                {task.status}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">{task.department}</span>
            </div>
            <h2
              id="task-detail-modal-title"
              className="text-base font-bold text-slate-900 leading-snug"
            >
              {task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close task details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Description */}
          <div className="p-4 rounded-xl bg-[#f8fafc] border border-slate-200">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">
              Description
            </div>
            <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
              {task.description}
            </p>
          </div>

          {/* Complete Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                <span>Start Date</span>
              </div>
              <div className="font-mono font-semibold text-slate-900 mt-1">{task.startDate}</div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                <span>Due Date</span>
              </div>
              <div className="font-mono font-semibold text-slate-900 mt-1">{task.dueDate}</div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>Current Status</span>
              </div>
              {canChangeStatus ? (
                <select
                  aria-label="Update task status"
                  value={task.status}
                  onChange={(e) => onRequestStatusChange(task, e.target.value as TaskStatus)}
                  className="mt-1 w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="mt-1 inline-flex items-center gap-1 text-slate-600 font-semibold">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>{task.status}</span>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>Assigned Employee</span>
              </div>
              {canReassign ? (
                <SearchablePicker
                  ariaLabel="Reassign task employee"
                  value={task.assignedEmployeeId}
                  onChange={(val) => onReassignEmployee(task, val)}
                  options={employees.map((emp) => ({
                    value: emp.id,
                    label: emp.name,
                    code: emp.userId,
                    group: emp.role,
                    searchText: `${emp.name} ${emp.userId} ${emp.role}`,
                  }))}
                  searchPlaceholder="Search employee..."
                  headerLabel="Reassign Employee"
                  size="sm"
                  className="mt-1"
                />
              ) : (
                <div className="font-semibold text-slate-900 mt-1">{task.assignedEmployeeName}</div>
              )}
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                <span>Department</span>
              </div>
              <div className="font-semibold text-slate-900 mt-1">{task.department}</div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <User className="w-3 h-3" />
                <span>Created By</span>
              </div>
              <div className="font-semibold text-slate-900 mt-1">{task.createdByName}</div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Created Date</span>
              </div>
              <div className="font-mono text-[11px] font-medium text-slate-700 mt-1">
                {formatTaskTimestamp(task.createdAt)}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-white">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>Last Updated Date</span>
              </div>
              <div className="font-mono text-[11px] font-medium text-slate-700 mt-1">
                {formatTaskTimestamp(task.updatedAt)}
              </div>
            </div>

            {task.completedAt && (
              <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#115e38] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Completed Date</span>
                </div>
                <div className="font-mono text-[11px] font-semibold text-[#115e38]">
                  {formatTaskTimestamp(task.completedAt)}
                </div>
              </div>
            )}
          </div>

          {/* Attachments Section */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Paperclip className="w-3.5 h-3.5 text-[#115e38]" />
                <span>Attachments ({attachments.length})</span>
              </div>
              {canChangeStatus && (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xls,.xlsx,.doc,.docx"
                    onChange={(e) => void handleUploadAttachments(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#115e38] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 cursor-pointer"
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>Add Attachment</span>
                  </button>
                </div>
              )}
            </div>

            {uploadError && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {attachments.length > 0 ? (
              <div className="space-y-1.5">
                {attachments.map((att) => {
                  const safe = isSafeAttachmentUrl(att.dataUrl);
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{att.fileName}</div>
                        <div className="text-[10px] text-slate-400">
                          {formatFileSize(att.fileSize)} · Uploaded by {att.uploadedByName} ·{' '}
                          {formatTaskTimestamp(att.createdAt)}
                        </div>
                      </div>
                      {safe && canChangeStatus && (
                        <a
                          href={att.dataUrl}
                          download={att.fileName}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-400">No files attached to this task.</div>
            )}
          </div>

          {/* Comments & Activity History Tabs */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="flex items-center border-b border-slate-200 bg-slate-50/70 px-4 pt-2.5 gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('comments')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeSubTab === 'comments'
                    ? 'border-[#115e38] text-[#115e38]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Comments / Discussion ({comments.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('activity')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  activeSubTab === 'activity'
                    ? 'border-[#115e38] text-[#115e38]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Activity History ({activityLogs.length})</span>
              </button>
            </div>

            {activeSubTab === 'comments' ? (
              <div className="p-4 space-y-4">
                {comments.length > 0 ? (
                  <div className="space-y-3" data-testid="task-comments-list">
                    {comments.map((comment) => (
                      <div
                        key={comment.id}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200/80"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {comment.authorName}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-500">
                              {comment.authorRole}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400">
                            {formatTaskTimestamp(comment.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {comment.body}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No comments yet. Start the discussion below.
                  </div>
                )}

                {canComment && (
                  <form onSubmit={handleCommentSubmit} className="space-y-2 pt-2 border-t border-slate-100">
                    <label
                      htmlFor="task-new-comment-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Add Comment
                    </label>
                    {commentError && (
                      <div className="text-[11px] text-rose-600">{commentError}</div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <textarea
                        id="task-new-comment-input"
                        rows={2}
                        value={commentBody}
                        onChange={(e) => {
                          setCommentBody(e.target.value);
                          if (commentError) setCommentError(null);
                        }}
                        placeholder="Write an update, question, or completion note..."
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] shadow-xs self-end cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Post Comment</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="p-4">
                {activityLogs.length > 0 ? (
                  <ol className="space-y-2.5" data-testid="task-activity-list">
                    {activityLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-start justify-between gap-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/70 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900">{log.action}</span>
                          <span className="text-slate-400"> · {log.actorName}</span>
                          <div className="text-[11px] text-slate-600 mt-0.5">{log.details}</div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {formatTaskTimestamp(log.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No activity recorded yet.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-[#f8fafc] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => onOpenEdit(task)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Task</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(task)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Task</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
