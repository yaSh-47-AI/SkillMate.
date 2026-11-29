import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function ImageLightbox({ image, onClose }) {
  const lightboxRef = useRef(null);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;
    if (image && !dialog.open) {
      dialog.showModal();
    } else if (!image && dialog.open) {
      dialog.close();
    }
  }, [image]);

  return (
    <dialog
      ref={lightboxRef}
      closedby="any"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === lightboxRef.current) {
          onClose();
        }
      }}
      className="backdrop:bg-black/85 backdrop:backdrop-blur-sm bg-transparent p-4 max-w-4xl w-full m-auto rounded-2xl outline-none"
    >
      {image && (
        <div className="relative flex flex-col items-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            className="absolute top-3 right-3 z-10 h-9 w-9 rounded-full bg-[#121215]/90 border border-white/15 text-[#FAFAFA] hover:bg-[#18181B] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
          <img
            src={image.url}
            alt={image.title || 'Post media'}
            className="max-h-[85dvh] w-auto max-w-full rounded-xl border border-white/10 object-contain"
          />
        </div>
      )}
    </dialog>
  );
}
