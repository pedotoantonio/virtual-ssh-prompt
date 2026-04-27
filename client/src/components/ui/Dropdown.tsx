/**
 * Dropdown Component with Portal
 * Renders dropdown outside the DOM hierarchy to avoid overflow issues
 */

import { useEffect, useRef, useState, ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface DropdownProps {
  isOpen: boolean;
  onClose: () => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: 'left' | 'right';
  className?: string;
}

export function Dropdown({
  isOpen,
  onClose,
  trigger,
  children,
  align = 'left',
  className = '',
}: DropdownProps) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  // Update dropdown position when open
  useEffect(() => {
    if (isOpen && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const dropdownWidth = 256; // w-64 = 16rem = 256px

      let left = rect.left;
      if (align === 'right') {
        left = rect.right - dropdownWidth;
      }

      // Ensure dropdown doesn't go off-screen
      if (left + dropdownWidth > window.innerWidth) {
        left = window.innerWidth - dropdownWidth - 8;
      }
      if (left < 8) {
        left = 8;
      }

      setPosition({
        top: rect.bottom + 4,
        left: left,
      });
    }
  }, [isOpen, align]);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;

      // Check if click is inside dropdown content
      if (dropdownRef.current && dropdownRef.current.contains(target)) {
        return; // Don't close, let the click propagate
      }

      // Check if click is on trigger
      if (triggerRef.current && triggerRef.current.contains(target)) {
        return; // Don't close, trigger handles toggle
      }

      // Click is outside, close dropdown
      onClose();
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    // Use mousedown in bubble phase to detect outside clicks
    // This fires before click, allowing onClick handlers to work
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }, 10);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  // Close on scroll
  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = () => {
      onClose();
    };

    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [isOpen, onClose]);

  const portalElement = document.getElementById('dropdown-portal');

  return (
    <div ref={triggerRef} className="relative">
      {trigger}
      {isOpen &&
        portalElement &&
        createPortal(
          <div
            ref={dropdownRef}
            className={`fixed z-[9999] ${className}`}
            style={{
              top: position.top,
              left: position.left,
            }}
          >
            {children}
          </div>,
          portalElement
        )}
    </div>
  );
}

export default Dropdown;
