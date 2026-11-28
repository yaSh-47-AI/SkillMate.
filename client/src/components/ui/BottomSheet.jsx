import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export function BottomSheet({ open, onClose, title, subtitle, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  // Fallback light-dismiss when browser lacks native `closedby="any"` (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (event) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const onPointerDown = (event) => {
      pressedOutsideRef.current = isOutside(event);
    };

    const onPointerUp = (event) => {
      if (pressedOutsideRef.current && isOutside(event)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="studio-sheet"
    >
      <div className="w-full rounded-t-[20px] md:rounded-2xl bg-[#121215]/95 backdrop-blur-xl border border-white/[0.08] border-t-white/[0.12] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-5">
        <div
          className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/15 md:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-base font-semibold tracking-tight text-[#FAFAFA] truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[#A1A1AA] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close sheet"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#18181B] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/[0.16] active:scale-95 transition duration-150 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto max-h-[68dvh]">{children}</div>
      </div>
    </dialog>
  );
}
