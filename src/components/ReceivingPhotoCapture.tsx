import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Maximize2,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';
import {
  PendingReceivingPhoto,
  formatPhotoFileSize,
  isSafeReceivingPhotoUrl,
  prepareReceivingPhotoFile,
} from '../utils/receivingPhotos';
import { formatAttributionTimestamp } from '../utils/auditTrail';

interface ReceivingPhotoCaptureProps {
  photo: PendingReceivingPhoto | null;
  onChange: (photo: PendingReceivingPhoto | null) => void;
  onOpenFullPreview: (photoUrl: string, meta?: ReceivingPhotoModalMeta) => void;
  rcvNumber: string;
  challanNo?: string;
  deliveryPersonName?: string;
  uploadedBy?: string;
  disabled?: boolean;
}

export interface ReceivingPhotoModalMeta {
  rcvNumber?: string;
  challanNo?: string;
  deliveryPersonName?: string;
  deliveryPersonDetails?: string;
  fileName?: string;
  uploadedAt?: string;
  uploadedBy?: string;
}

export const ReceivingPhotoCapture: React.FC<ReceivingPhotoCaptureProps> = ({
  photo,
  onChange,
  onOpenFullPreview,
  rcvNumber,
  challanNo,
  deliveryPersonName,
  uploadedBy,
  disabled = false,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [photo?.previewDataUrl]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-capturing or re-selecting the same filename works smoothly
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setIsProcessing(true);
    try {
      const prepared = await prepareReceivingPhotoFile(file);
      onChange(prepared);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to attach photo. Please try another image.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const hasSafePreview = photo ? isSafeReceivingPhotoUrl(photo.previewDataUrl) : false;

  return (
    <div
      data-testid="warehouse-photo-capture-section"
      className={`rounded-xl border p-4 transition-colors ${
        photo
          ? 'bg-emerald-50/40 border-emerald-200'
          : 'bg-amber-50/40 border-amber-200'
      }`}
    >
      {/* Hidden native inputs: one with capture="environment" for live rear camera, one for image file upload */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        data-testid="grn-camera-input"
        aria-label="Take live photo of incoming goods or vehicle"
        onChange={handleFileSelected}
        disabled={disabled || isProcessing}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        data-testid="grn-upload-input"
        aria-label="Upload photo of incoming goods or vehicle"
        onChange={handleFileSelected}
        disabled={disabled || isProcessing}
        className="hidden"
      />

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-900">
              Goods / Vehicle Receiving Photo
            </span>
            <span
              className={`text-[11px] font-semibold ${
                photo ? 'text-[#115e38]' : 'text-amber-800'
              }`}
            >
              {photo ? '· Attached' : '· Mandatory for Warehouse Receiving'}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Capture a live photo of the incoming consignment or delivery vehicle, or upload an image file before confirming this GRN.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={disabled || isProcessing}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-xs disabled:opacity-50 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{isProcessing ? 'Processing...' : photo ? 'Retake Photo' : 'Take Live Photo'}</span>
          </button>

          <button
            type="button"
            disabled={disabled || isProcessing}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-slate-600" />
            <span>{photo ? 'Replace Image' : 'Upload Image'}</span>
          </button>
        </div>
      </div>

      {photoError && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{photoError}</span>
        </div>
      )}

      {photo ? (
        <div className="mt-3 pt-3 border-t border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              data-testid="grn-photo-thumbnail"
              aria-label="Open receiving photo in full-page preview"
              onClick={() => {
                if (hasSafePreview) {
                  onOpenFullPreview(photo.previewDataUrl, {
                    rcvNumber,
                    challanNo,
                    deliveryPersonName,
                    fileName: photo.fileName,
                    uploadedAt: photo.capturedAt,
                    uploadedBy,
                  });
                }
              }}
              className="group relative w-20 h-20 rounded-xl overflow-hidden border border-emerald-300 bg-slate-100 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#115e38]"
            >
              {hasSafePreview && !imgBroken ? (
                <img
                  src={photo.previewDataUrl}
                  alt={`Incoming goods preview for ${rcvNumber}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgBroken(true)}
                  className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <ImageIcon className="w-6 h-6" />
                </div>
              )}
              <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-colors flex items-center justify-center">
                <Maximize2 className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
              </span>
            </button>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#115e38] shrink-0" />
                <span className="truncate">{photo.fileName}</span>
              </div>
              <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                {formatPhotoFileSize(photo.fileSize)} · Captured {formatAttributionTimestamp(photo.capturedAt)}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (hasSafePreview) {
                    onOpenFullPreview(photo.previewDataUrl, {
                      rcvNumber,
                      challanNo,
                      deliveryPersonName,
                      fileName: photo.fileName,
                      uploadedAt: photo.capturedAt,
                      uploadedBy,
                    });
                  }
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#115e38] hover:underline cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Click thumbnail to view full size</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setPhotoError(null);
              onChange(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer self-start sm:self-center shrink-0 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove</span>
          </button>
        </div>
      ) : (
        <div className="mt-3 pt-3 border-t border-amber-200/70 flex items-center gap-2 text-[11px] text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            No photo attached yet. <strong>Confirm &amp; Save Receiving</strong> stays disabled until a goods or vehicle photo is attached.
          </span>
        </div>
      )}
    </div>
  );
};

interface ReceivingPhotoLightboxModalProps {
  photoUrl: string | null;
  meta?: ReceivingPhotoModalMeta;
  onClose: () => void;
}

export const ReceivingPhotoLightboxModal: React.FC<ReceivingPhotoLightboxModalProps> = ({
  photoUrl,
  meta,
  onClose,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  useEffect(() => {
    if (!photoUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [photoUrl, onClose]);

  if (!photoUrl || !isSafeReceivingPhotoUrl(photoUrl)) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Receiving photo full preview${meta?.rcvNumber ? ` for ${meta.rcvNumber}` : ''}`}
      data-testid="grn-photo-lightbox-modal"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex flex-col bg-slate-950/92 backdrop-blur-xs"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="px-4 sm:px-6 py-3.5 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-4 text-white shrink-0"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap text-sm font-bold">
            <span>{meta?.rcvNumber ? `Receiving Photo · ${meta.rcvNumber}` : 'Goods / Vehicle Receiving Photo'}</span>
            {meta?.fileName && (
              <span className="text-xs font-mono font-normal text-slate-400 truncate">
                {meta.fileName}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-300 flex items-center gap-2 flex-wrap mt-0.5">
            {meta?.challanNo && <span>Challan / Vehicle: {meta.challanNo}</span>}
            {meta?.challanNo && (meta?.deliveryPersonName || meta?.uploadedBy) && <span>·</span>}
            {meta?.deliveryPersonName && <span>Delivered by: {meta.deliveryPersonName}</span>}
            {meta?.deliveryPersonDetails && <span>({meta.deliveryPersonDetails})</span>}
            {meta?.deliveryPersonName && meta?.uploadedBy && <span>·</span>}
            {meta?.uploadedBy && <span>Uploaded by: {meta.uploadedBy}</span>}
            {meta?.uploadedAt && (
              <>
                <span>·</span>
                <span className="font-mono text-slate-400">
                  {formatAttributionTimestamp(meta.uploadedAt)}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close full photo preview"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0 transition-colors"
        >
          <X className="w-4 h-4" />
          <span>Close</span>
          <span className="text-[10px] font-mono text-slate-400 ml-0.5">ESC</span>
        </button>
      </div>

      {/* Full-Page Image Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 overflow-auto">
        {!imgFailed ? (
          <img
            src={photoUrl}
            alt={`Full-size incoming goods photo${meta?.rcvNumber ? ` for ${meta.rcvNumber}` : ''}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            onError={() => setImgFailed(true)}
            className="max-w-full max-h-full object-contain rounded-xl shadow-2xl border border-slate-800 bg-slate-900"
          />
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-8 text-center text-slate-300 space-y-2 max-w-md"
          >
            <ImageIcon className="w-10 h-10 mx-auto text-slate-500" />
            <div className="text-sm font-semibold text-white">Unable to display image</div>
            <p className="text-xs text-slate-400">
              The photo link could not be loaded. Re-upload the receiving photo if needed.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
