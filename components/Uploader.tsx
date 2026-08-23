"use client";

import { useCallback, useId, useRef, useState } from "react";

const ACCEPTED_MIME_TYPES = ["image/png", "image/jpeg", "application/pdf"];
const ACCEPTED_INPUT_ATTR = "image/png,image/jpeg,application/pdf";
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

interface UploaderProps {
  /** Called with the selected files (only those that pass the type + size checks). */
  onFilesSelect: (files: File[]) => void;
  /** Disables interaction (e.g. while extraction/analysis is in progress). */
  disabled?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Uploader({ onFilesSelect, disabled = false }: UploaderProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Counts nested drag-enter/leave events so the dropzone doesn't flicker
  // when the pointer passes over a child element while dragging.
  const dragCounter = useRef(0);

  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFileNames, setLastFileNames] = useState<string[]>([]);

  const handleFiles = useCallback(
    (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;

      const allFiles = Array.from(fileList);
      const validFiles: File[] = [];
      let invalidTypeCount = 0;
      let oversizedCount = 0;

      for (const file of allFiles) {
        if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
          invalidTypeCount += 1;
          continue;
        }
        if (file.size > MAX_FILE_SIZE_BYTES) {
          oversizedCount += 1;
          continue;
        }
        validFiles.push(file);
      }

      if (validFiles.length === 0) {
        if (oversizedCount > 0 && invalidTypeCount === 0) {
          setError(
            oversizedCount === 1
              ? "File exceeds 5MB limit."
              : `${oversizedCount} files exceed the 5MB limit.`,
          );
        } else {
          setError("That file type isn't supported. Upload PNG, JPEG, or PDF files.");
        }
        return;
      }

      const skipMessages: string[] = [];
      if (invalidTypeCount > 0) {
        skipMessages.push(
          `${invalidTypeCount} file${invalidTypeCount === 1 ? "" : "s"} skipped (unsupported type)`,
        );
      }
      if (oversizedCount > 0) {
        skipMessages.push(
          `${oversizedCount} file${oversizedCount === 1 ? "" : "s"} skipped (exceeds 5MB limit)`,
        );
      }

      setError(skipMessages.length > 0 ? `${skipMessages.join("; ")}.` : null);
      setLastFileNames(validFiles.map((file) => `${file.name} · ${formatFileSize(file.size)}`));
      onFilesSelect(validFiles);
    },
    [onFilesSelect],
  );


  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragCounter.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (disabled) return;
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // Required so the browser allows a drop on this element.
    event.preventDefault();
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragCounter.current = 0;
    setIsDragging(false);
    if (disabled) return;
    handleFiles(event.dataTransfer.files);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files);
    // Allow re-selecting the same file(s) twice in a row.
    event.target.value = "";
  };

  return (
    <div className="w-full">
      <div
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        data-dragging={isDragging}
        data-disabled={disabled}
        className="group relative flex flex-col items-center justify-center gap-3 rounded-xl border-4 border-dashed border-slate-900 bg-white px-6 py-12 text-center transition-all duration-150 focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-2 data-[dragging=true]:border-indigo-600 data-[dragging=true]:bg-indigo-50 data-[dragging=true]:ring-4 data-[dragging=true]:ring-indigo-600/20 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-60 dark:border-slate-100 dark:bg-slate-800 dark:focus-within:ring-offset-slate-800 dark:data-[dragging=true]:border-indigo-400 dark:data-[dragging=true]:bg-indigo-500/10 dark:data-[dragging=true]:ring-indigo-400/20"
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPTED_INPUT_ATTR}
          multiple
          onChange={handleInputChange}
          disabled={disabled}
          className="sr-only"
        />

        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="h-10 w-10 text-slate-900 transition-colors duration-150 group-data-[dragging=true]:text-indigo-600 dark:text-slate-100 dark:group-data-[dragging=true]:text-indigo-400"
        >
          <path
            d="M12 16V4M12 4L7 9M12 4l5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <label htmlFor={inputId} className="cursor-pointer text-sm text-slate-700 dark:text-slate-300">
          <span className="font-bold text-indigo-600 underline decoration-2 underline-offset-4 group-data-[dragging=true]:text-indigo-700 dark:text-indigo-400 dark:group-data-[dragging=true]:text-indigo-300">
            Choose file(s)
          </span>{" "}
          or drag them here
        </label>

        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
          PNG, JPEG, or PDF — up to 5MB each, multiple files supported
        </p>

        {lastFileNames.length > 0 && !error && (
          <div className="mt-1 max-w-full space-y-0.5">
            {lastFileNames.map((name, index) => (
              <p
                key={index}
                className="max-w-full truncate text-xs font-medium text-indigo-600 dark:text-indigo-400"
              >
                {name}
              </p>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
