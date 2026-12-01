import { useRef, useState } from 'react';
import { FileAudio, FileImage, FileVideo, Trash2, UploadCloud } from 'lucide-react';
import { formatBytes } from '../utils/formatters';
import { inferMediaType } from '../services/api';
import { VideoPreview } from './VideoPreview';
import { AudioPreview } from './AudioPreview';

type ModeFilter = 'multimodal' | 'video' | 'image' | 'audio';

const MODE_CONFIG: Record<
  ModeFilter,
  { extensions: string[]; accept: string; subtitle: string; title: string }
> = {
  multimodal: {
    extensions: ['mp4', 'mov', 'avi', 'mkv', 'mp3', 'wav', 'jpg', 'jpeg', 'png'],
    accept: '.mp4,.mov,.avi,.mkv,.mp3,.wav,.jpg,.jpeg,.png,video/*,audio/*,image/*',
    title: 'Drag and drop media for multimodal inspection',
    subtitle: 'Video (MP4, MOV, AVI, MKV) · Audio (MP3, WAV) · Image (JPG, JPEG, PNG)',
  },
  video: {
    extensions: ['mp4', 'mov', 'avi', 'mkv'],
    accept: '.mp4,.mov,.avi,.mkv,video/*',
    title: 'Drag and drop a video file for visual + AV-sync inspection',
    subtitle: 'Supported Video Containers: MP4, MOV, AVI, MKV (up to 50 MB)',
  },
  image: {
    extensions: ['jpg', 'jpeg', 'png'],
    accept: '.jpg,.jpeg,.png,image/jpeg,image/png',
    title: 'Drag and drop a still image for spatial inspection',
    subtitle: 'Supported Image Formats: JPG, JPEG, PNG (up to 50 MB)',
  },
  audio: {
    extensions: ['mp3', 'wav'],
    accept: '.mp3,.wav,audio/mpeg,audio/wav',
    title: 'Drag and drop an audio recording for acoustic inspection',
    subtitle: 'Supported Audio Formats: MP3, WAV (up to 50 MB)',
  },
};

interface UploadBoxProps {
  mode?: ModeFilter;
  selectedFile: File | null;
  previewUrl: string | null;
  disabled?: boolean;
  validationError: string | null;
  onFileSelect: (file: File) => void;
  onFileClear: () => void;
  onValidationError: (msg: string | null) => void;
}

export function UploadBox({
  mode = 'multimodal',
  selectedFile,
  previewUrl,
  disabled = false,
  validationError,
  onFileSelect,
  onFileClear,
  onValidationError,
}: UploadBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const config = MODE_CONFIG[mode];

  const validateAndAccept = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!config.extensions.includes(ext)) {
      onValidationError(
        `Unsupported format ".${ext || 'unknown'}" for ${mode} mode. Allowed: ${config.extensions
          .map((e) => e.toUpperCase())
          .join(', ')}.`
      );
      return;
    }
    if (file.size === 0) {
      onValidationError('The selected file is empty (0 bytes). Please choose a valid media file.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      onValidationError('File exceeds the 50 MB server upload limit.');
      return;
    }
    onValidationError(null);
    onFileSelect(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      validateAndAccept(dropped);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    if (chosen) {
      validateAndAccept(chosen);
    }
    e.target.value = '';
  };

  const mediaType = selectedFile ? inferMediaType(selectedFile.name, selectedFile.type) : null;

  return (
    <div className="space-y-4">
      {!selectedFile ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
            isDragging
              ? 'border-[#10B981] bg-[#10B981]/10'
              : 'border-slate-700/80 bg-[#101827]/70 hover:border-slate-600'
          }`}
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
            <UploadCloud className="h-6 w-6" />
          </div>

          <h3 className="mt-4 text-base font-semibold text-[#F8FAFC]">{config.title}</h3>
          <p className="mt-1.5 text-sm text-[#94A3B8]">{config.subtitle}</p>

          <div className="mt-6 flex items-center justify-center">
            <input
              ref={inputRef}
              type="file"
              accept={config.accept}
              onChange={handleInputChange}
              disabled={disabled}
              className="hidden"
              aria-label="Browse media files"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="min-h-[42px] rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              Browse Files
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
                {mediaType === 'video' ? (
                  <FileVideo className="h-5 w-5" />
                ) : mediaType === 'audio' ? (
                  <FileAudio className="h-5 w-5" />
                ) : (
                  <FileImage className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#F8FAFC]">{selectedFile.name}</p>
                <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                  {mediaType ? mediaType.charAt(0).toUpperCase() + mediaType.slice(1) : 'Media'} ·{' '}
                  {formatBytes(selectedFile.size)}
                  {selectedFile.type ? ` · ${selectedFile.type}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={disabled}
              onClick={onFileClear}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:border-[#EF4444]/50 hover:text-[#EF4444] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove File
            </button>
          </div>

          {previewUrl && mediaType === 'video' && (
            <VideoPreview
              src={previewUrl}
              fileName={selectedFile.name}
              fileSizeBytes={selectedFile.size}
            />
          )}

          {previewUrl && mediaType === 'audio' && (
            <AudioPreview
              src={previewUrl}
              fileName={selectedFile.name}
              fileSizeBytes={selectedFile.size}
            />
          )}

          {previewUrl && mediaType === 'image' && (
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#080D18]">
              <img
                src={previewUrl}
                alt={`Preview of ${selectedFile.name}`}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-80 w-auto object-contain"
              />
            </div>
          )}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#FCA5A5]"
        >
          {validationError}
        </div>
      )}
    </div>
  );
}
