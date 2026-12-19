'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { apiFetch } from '@/lib/api-fetch';
import { imageProblem } from '@/components/builder/upload';
import { prepareImage } from '@/components/builder/image-prepare';
import { normalizeEditorHtml } from '@/lib/editor-html';
import 'react-quill-new/dist/quill.snow.css';

const ReactQuill = dynamic(
  async () => {
    // react-quill-new (Quill 2): maintained fork; react-quill is stuck on Quill 1.3.7 (GHSA-4943-9vgg-gr5r).
    const { default: RQ } = await import('react-quill-new');
    return RQ;
  },
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[200px] bg-gray-100 dark:bg-gray-700 animate-pulse rounded-lg border border-gray-300 dark:border-gray-600" />
    ),
  }
) as React.ComponentType<{
  theme?: string;
  value?: string;
  onChange?: (content: string) => void;
  onBlur?: () => void;
  modules?: Record<string, unknown>;
  formats?: string[];
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
}>;

interface RichTextEditorProps {
  value: string;
  onChange: (content: string) => void;
  placeholder?: string;
  height?: number;
  disabled?: boolean;
  onBlur?: () => void;
}

export default function RichTextEditor({
  value,
  onChange,
  height = 300,
  disabled = false,
  onBlur,
  placeholder,
}: RichTextEditorProps) {
  // Keep in sync when parent loads content asynchronously (the editor can miss prop updates)
  const [innerValue, setInnerValue] = React.useState(value ?? '');
  React.useEffect(() => {
    setInnerValue(value ?? '');
  }, [value]);

  const modules = React.useMemo(
    () => ({
      toolbar: {
        container: [
          [{ header: [1, 2, false] }],
          ['bold', 'italic', 'underline', 'strike'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          [{ indent: '-1' }, { indent: '+1' }],
          ['link', 'image'],
          ['clean'],
        ],
        handlers: {
          image: function (this: { quill: { getSelection: (b: boolean) => { index: number } | null; getLength: () => number; insertEmbed: (i: number, type: string, value: string) => void } }) {
            const quill = this.quill;
            const input = document.createElement('input');
            input.setAttribute('type', 'file');
            input.setAttribute('accept', 'image/*');
            input.click();
            input.onchange = async () => {
              const picked = input.files?.[0];
              if (!picked) return;
              const file = await prepareImage(picked);
              const problem = imageProblem(file);
              if (problem) { alert(problem); return; }
              try {
                const formData = new FormData();
                formData.append('image', file, file.name);

                const response = await apiFetch('/api/upload/instructor', {
                  method: 'POST',
                  body: formData,
                });

                if (!response.ok) {
                  const errorData = await response.json().catch(() => ({ error: 'Upload failed' }));
                  throw new Error(errorData.error || `Upload failed with status ${response.status}`);
                }

                const data = await response.json();
                const imageUrl = data.url || data.imageUrl || data.secureUrl;
                if (!imageUrl) {
                  throw new Error('No image URL returned from server');
                }

                const range = quill.getSelection(true);
                const index = range ? range.index : Math.max(0, quill.getLength() - 1);
                quill.insertEmbed(index, 'image', imageUrl);
              } catch (error: unknown) {
                const message = error instanceof Error ? error.message : 'Image upload failed';
                console.error('Image upload error:');
                alert(message);
              }
            };
          },
        },
      },
    }),
    []
  );

  const formats = React.useMemo(
    () => [
      'header',
      'bold',
      'italic',
      'underline',
      'strike',
      'list',
      'indent',
      'link',
      'image',
    ],
    []
  );

  return (
    <div
      className="rich-text-editor-root w-full bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden"
      style={{ ['--rich-editor-min-height' as string]: `${height}px` }}
    >
      <ReactQuill
        theme="snow"
        value={innerValue}
        onChange={(raw) => {
          // Quill 2's semantic HTML writes every space as &nbsp;, which stops saved text wrapping.
          const html = normalizeEditorHtml(raw);
          setInnerValue(html);
          onChange(html);
        }}
        onBlur={onBlur}
        modules={modules}
        formats={formats}
        readOnly={disabled}
        placeholder={placeholder}
        className="rich-text-editor-quill"
      />
    </div>
  );
}
