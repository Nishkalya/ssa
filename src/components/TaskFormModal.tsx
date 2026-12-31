import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Paperclip,
  Trash2,
  AlertCircle,
  Loader2,
  Calendar,
  User,
  Building2,
  Flag,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import { SearchablePicker } from './SearchablePicker';
import {
  TaskAttachment,
  TaskDepartment,
  TaskFormInput,
  TaskPriority,
  TaskRecord,
} from '../types/taskManagement';
import {
  TASK_DEPARTMENTS,
  TASK_PRIORITIES,
  formatFileSize,
  inferDepartmentFromRole,
  validateAttachmentFile,
  validateTaskForm,
} from '../utils/taskManagement';

export interface StagedAttachment {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  dataUrl: string;
}

interface TaskFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialTask?: TaskRecord | null;
  existingAttachments?: TaskAttachment[];
  employees: ERPUser[];
  currentUser: ERPUser;
  todayIso: string;
  onClose: () => void;
  onSave: (input: TaskFormInput, newAttachments: StagedAttachment[]) => Promise<void> | void;
}

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  Low: 'bg-slate-100 text-slate-700 border-slate-300',
  Medium: 'bg-blue-50 text-blue-700 border-blue-300',
  High: 'bg-orange-50 text-orange-700 border-orange-300',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-300',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  isOpen,
  mode,
  initialTask,
  existingAttachments = [],
  employees,
  currentUser,
  todayIso,
  onClose,
  onSave,
}) => {
  const activeEmployees = employees.filter((e) => e.status === 'Active');
  const selectableEmployees = activeEmployees.length > 0 ? activeEmployees : employees;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [department, setDepartment] = useState<TaskDepartment>('Operations');
  const [stagedAttachments, setStagedAttachments] = useState<StagedAttachment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description);
      setStartDate(initialTask.startDate);
      setDueDate(initialTask.dueDate);
      setPriority(initialTask.priority);
      setAssignedEmployeeId(initialTask.assignedEmployeeId);
      setDepartment(initialTask.department);
    } else {
      const defaultAssignee =
        selectableEmployees.find((e) => e.id === currentUser.id) || selectableEmployees[0];
      setTitle('');
      setDescription('');
      setStartDate(todayIso);
      setDueDate(todayIso);
      setPriority('Medium');
      setAssignedEmployeeId(defaultAssignee?.id || '');
      setDepartment(defaultAssignee ? inferDepartmentFromRole(defaultAssignee.role) : 'Operations');
    }
    setStagedAttachments([]);
    setErrorMsg(null);
    setIsSaving(false);
  }, [isOpen, mode, initialTask, todayIso, currentUser.id]);

  if (!isOpen) return null;

  const handleEmployeeSelect = (nextEmpId: string) => {
    setAssignedEmployeeId(nextEmpId);
    const emp = employees.find((e) => e.id === nextEmpId);
    if (emp && mode === 'create') {
      setDepartment(inferDepartmentFromRole(emp.role));
    }
    if (errorMsg) setErrorMsg(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);

    const added: StagedAttachment[] = [];
    for (const file of Array.from(files)) {
      const check = validateAttachmentFile({
        name: file.name,
        size: file.size,
        type: file.type,
      });
      if (!check.valid) {
        setErrorMsg(check.error || 'Invalid attachment file.');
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
        setErrorMsg(`Could not read attachment "${file.name}".`);
      }
    }

    if (added.length > 0) {
      setStagedAttachments((prev) => [...prev, ...added]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input: TaskFormInput = {
      title,
      description,
      startDate,
      dueDate,
      priority,
      assignedEmployeeId,
      department,
    };

    const validation = validateTaskForm(input, employees);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Please complete all required fields.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(input, stagedAttachments);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-form-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div>
            <h2
              id="task-form-modal-title"
              className="text-base font-bold text-slate-900 leading-tight"
            >
              {mode === 'create' ? 'Add New Task' : 'Edit Task Details'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'create'
                ? 'Assign work to ERP staff and automatically classify by due date.'
                : 'Update schedule, priority, or assignment. Audit logs remain intact.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task form modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Task Title */}
          <div>
            <label
              htmlFor="task-title-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Task Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="task-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g., Follow up on pending vendor GST invoice reconciliation"
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
          </div>

          {/* Task Description */}
          <div>
            <label
              htmlFor="task-description-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Task Description <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="task-description-input"
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Provide clear action steps, reference documents (PO/SO/GRN), or deliverables..."
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] resize-y"
            />
          </div>

          {/* Start Date & Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="task-start-date-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Start Date <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                id="task-start-date-input"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
              />
            </div>

            <div>
              <label
                htmlFor="task-due-date-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Due Date <span className="text-rose-500">*</span>
                </span>
              </label>
              <input
                id="task-due-date-input"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
              />
            </div>
          </div>

          {/* Priority */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
              <Flag className="w-3.5 h-3.5 text-slate-400" />
              <span>
                Priority <span className="text-rose-500">*</span>
              </span>
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Task Priority">
              {TASK_PRIORITIES.map((p) => {
                const selected = priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPriority(p)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      selected
                        ? `${PRIORITY_STYLE[p]} ring-1 ring-current shadow-2xs`
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Assign To: Employee & Department */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="task-assignee-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Assign To (Employee) <span className="text-rose-500">*</span>
                </span>
              </label>
              <SearchablePicker
                id="task-assignee-select"
                value={assignedEmployeeId}
                onChange={(val) => handleEmployeeSelect(val)}
                options={selectableEmployees.map((emp) => ({
                  value: emp.id,
                  label: emp.name,
                  code: emp.userId,
                  group: emp.role,
                  searchText: `${emp.name} ${emp.userId} ${emp.role}`,
                }))}
                emptyOptionLabel="Select ERP employee..."
                placeholder="Select ERP employee..."
                searchPlaceholder="Search employee by name, ID, or role..."
                headerLabel="Assign Employee"
                allowClear
                size="sm"
              />
            </div>

            <div>
              <label
                htmlFor="task-department-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Department <span className="text-rose-500">*</span>
                </span>
              </label>
              <select
                id="task-department-select"
                value={department}
                onChange={(e) => setDepartment(e.target.value as TaskDepartment)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] cursor-pointer"
              >
                {TASK_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Task Attachments */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="task-attachments-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                <span>Task Attachments (optional)</span>
              </label>
              <span className="text-[11px] text-slate-400">PDF, Images, Office, CSV · Max 2 MB</span>
            </div>

            <div className="p-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/60">
              <input
                ref={fileInputRef}
                id="task-attachments-input"
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.xls,.xlsx,.doc,.docx"
                onChange={(e) => void handleFileChange(e)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-50 cursor-pointer"
              />

              {existingAttachments.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Existing Attachments ({existingAttachments.length})
                  </div>
                  {existingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white border border-slate-200 text-xs"
                    >
                      <span className="truncate font-medium text-slate-700">{att.fileName}</span>
                      <span className="text-[11px] text-slate-400 shrink-0 ml-2">
                        {formatFileSize(att.fileSize)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {stagedAttachments.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#115e38]">
                    Ready to Upload ({stagedAttachments.length})
                  </div>
                  {stagedAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-emerald-50/70 border border-emerald-200 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">{att.fileName}</span>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-[11px] text-slate-500">
                          {formatFileSize(att.fileSize)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedAttachments((prev) => prev.filter((item) => item.id !== att.id))
                          }
                          aria-label={`Remove attachment ${att.fileName}`}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-60 shadow-xs cursor-pointer"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{mode === 'create' ? 'Save Task' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
