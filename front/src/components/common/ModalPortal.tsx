import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface ModalPortalProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
}

let activeModalsCount = 0;
let originalOverflow = '';
const modalEscapeStack: Array<() => void> = [];

/**
 * Renderiza el modal directamente en document.body mediante un Portal de React.
 * Bloquea el scroll del fondo mientras haya algún modal abierto y soporta cierre
 * accesible con la tecla Escape sobre el modal superior de la pila.
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({ isOpen, onClose, children }) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    if (activeModalsCount === 0) {
      originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeModalsCount++;

    const escHandler = () => {
      onCloseRef.current?.();
    };
    modalEscapeStack.push(escHandler);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalEscapeStack[modalEscapeStack.length - 1] === escHandler) {
        if (onCloseRef.current) {
          e.stopPropagation();
          onCloseRef.current();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const idx = modalEscapeStack.lastIndexOf(escHandler);
      if (idx !== -1) modalEscapeStack.splice(idx, 1);

      activeModalsCount = Math.max(0, activeModalsCount - 1);
      if (activeModalsCount === 0) {
        document.body.style.overflow = originalOverflow;
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(<>{children}</>, document.body);
};
