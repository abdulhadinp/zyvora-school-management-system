'use client';

import { ChangeEvent, useRef, useState } from 'react';
import { ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';

const MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export interface ImageUploadProps {
  /** Current public URL of the image (null = none) */
  currentUrl: string | null;
  /** Supabase storage bucket name */
  bucket: 'school-assets' | 'user-avatars';
  /** Path prefix inside the bucket, e.g. "<schoolId>/logo" */
  storagePath: string;
  /** Label shown above the upload area */
  label?: string;
  /** Shape of the preview: "square" | "circle" */
  shape?: 'square' | 'circle';
  /** Called with the new public URL after a successful upload */
  onUpload: (publicUrl: string) => void;
  /** Called after a successful delete */
  onDelete?: () => void;
}

const supabase = createClient();

export function ImageUpload({
  currentUrl,
  bucket,
  storagePath,
  label = 'Upload Image',
  shape = 'square',
  onUpload,
  onDelete
}: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [preview, setPreview] = useState<string | null>(currentUrl);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error('Only JPG, PNG, WebP, or GIF images are allowed.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      toast.error(`Image must be smaller than 2 MB. Your file is ${(file.size / 1024 / 1024).toFixed(1)} MB.`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split('.').pop() ?? 'jpg';
      const path = `${storagePath}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(path, file, { upsert: true, contentType: file.type });

      if (uploadError) {
        toast.error(`Upload failed: ${uploadError.message}`);
        setUploading(false);
        if (inputRef.current) inputRef.current.value = '';
        return;
      }

      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(path);
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`; // cache-bust
      setPreview(publicUrl);
      onUpload(publicUrl);
      toast.success('Image uploaded successfully.');
    } catch (err) {
      toast.error(`Upload error: ${err instanceof Error ? err.message : 'Unknown'}`);
    }

    setUploading(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDelete = async () => {
    if (!preview) return;
    if (!window.confirm('Remove this image?')) return;
    setDeleting(true);

    try {
      const ext = preview.split('?')[0].split('.').pop() ?? 'jpg';
      const path = `${storagePath}.${ext}`;
      await supabase.storage.from(bucket).remove([path]);
      setPreview(null);
      onDelete?.();
      toast.success('Image removed.');
    } catch (err) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
    setDeleting(false);
  };

  const shapeClass = shape === 'circle' ? 'rounded-full' : 'rounded-2xl';

  return (
    <div className="space-y-3">
      {label && <p className="text-sm font-semibold text-slate-700">{label}</p>}

      {/* Preview */}
      {preview ? (
        <div className="relative inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Uploaded preview"
            className={`h-24 w-24 object-cover border border-slate-200 ${shapeClass}`}
          />
          {deleting ? (
            <div className={`absolute inset-0 flex items-center justify-center bg-white/70 ${shapeClass}`}>
              <Loader2 className="h-5 w-5 animate-spin text-slate-600" />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className={`absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center bg-rose-600 text-white shadow ${shapeClass}`}
              title="Remove image"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      ) : (
        <div
          className={`flex h-24 w-24 items-center justify-center border-2 border-dashed border-slate-300 bg-slate-50 ${shapeClass}`}
        >
          <ImageIcon className="h-8 w-8 text-slate-300" />
        </div>
      )}

      {/* Upload button */}
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700">
        {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        {uploading ? 'Uploading…' : 'Choose Image'}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFile}
          disabled={uploading || deleting}
        />
      </label>
      <p className="text-xs text-slate-400">Max 2 MB · JPG, PNG, WebP, GIF</p>
    </div>
  );
}
