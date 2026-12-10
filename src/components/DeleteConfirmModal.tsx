import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { ERPUser } from '../types/erp';

interface DeleteConfirmModalProps {
  user: ERPUser | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (userId: string) => void;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  user,
  isOpen,
  onClose,
  onConfirm,
}) => {
  if (!isOpen || !user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 mx-auto flex items-center justify-center mb-4">
            <Trash2 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 mb-1">
            Delete User Account?
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            Are you sure you want to delete <span className="font-semibold text-slate-800">{user.name}</span> (<span className="font-mono">{user.userId}</span>)? This will permanently revoke all 14 module permissions.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-white"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onConfirm(user.id);
              onClose();
            }}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-xs"
          >
            Yes, Delete
          </button>
        </div>
      </div>
    </div>
  );
};
