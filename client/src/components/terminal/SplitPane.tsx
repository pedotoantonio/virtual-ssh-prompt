/**
 * SplitPane Component
 * Resizable split view for terminals (horizontal and vertical)
 */

import { useState, useRef, useCallback, useEffect, ReactNode } from 'react';

export type SplitDirection = 'horizontal' | 'vertical';

interface SplitPaneProps {
  direction: SplitDirection;
  children: [ReactNode, ReactNode];
  defaultSizes?: [number, number]; // percentages
  minSize?: number; // minimum size in pixels
  onResize?: (sizes: [number, number]) => void;
}

export function SplitPane({
  direction,
  children,
  defaultSizes = [50, 50],
  minSize = 100,
  onResize,
}: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<[number, number]>(defaultSizes);
  const [isDragging, setIsDragging] = useState(false);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !containerRef.current) return;

      const container = containerRef.current;
      const rect = container.getBoundingClientRect();

      let ratio: number;
      if (direction === 'horizontal') {
        const offset = e.clientX - rect.left;
        ratio = (offset / rect.width) * 100;
      } else {
        const offset = e.clientY - rect.top;
        ratio = (offset / rect.height) * 100;
      }

      // Calculate min percentage based on minSize
      const containerSize = direction === 'horizontal' ? rect.width : rect.height;
      const minPercentage = (minSize / containerSize) * 100;

      // Clamp to valid range
      ratio = Math.max(minPercentage, Math.min(100 - minPercentage, ratio));

      const newSizes: [number, number] = [ratio, 100 - ratio];
      setSizes(newSizes);
      onResize?.(newSizes);
    },
    [isDragging, direction, minSize, onResize]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  const isHorizontal = direction === 'horizontal';

  return (
    <div
      ref={containerRef}
      className={`flex ${isHorizontal ? 'flex-row' : 'flex-col'} w-full h-full overflow-hidden`}
      style={{ cursor: isDragging ? (isHorizontal ? 'col-resize' : 'row-resize') : undefined }}
    >
      {/* First Pane */}
      <div
        className="overflow-hidden min-w-0 min-h-0"
        style={{
          [isHorizontal ? 'width' : 'height']: `${sizes[0]}%`,
          flexShrink: 0,
        }}
      >
        {children[0]}
      </div>

      {/* Resizer */}
      <div
        className={`flex-shrink-0 ${
          isHorizontal
            ? 'w-1 cursor-col-resize hover:bg-cyan-500/50'
            : 'h-1 cursor-row-resize hover:bg-cyan-500/50'
        } bg-gray-700 transition-colors ${isDragging ? 'bg-cyan-500' : ''}`}
        onMouseDown={handleMouseDown}
      />

      {/* Second Pane */}
      <div
        className="overflow-hidden min-w-0 min-h-0 flex-1"
        style={{
          [isHorizontal ? 'width' : 'height']: `${sizes[1]}%`,
        }}
      >
        {children[1]}
      </div>
    </div>
  );
}

// Layout node types for recursive split layouts
export type LayoutNode =
  | { type: 'terminal'; tabId: string }
  | { type: 'split-h'; children: [LayoutNode, LayoutNode]; sizes?: [number, number] }
  | { type: 'split-v'; children: [LayoutNode, LayoutNode]; sizes?: [number, number] };

interface LayoutRendererProps {
  layout: LayoutNode;
  renderTerminal: (tabId: string) => ReactNode;
  onLayoutChange?: (newLayout: LayoutNode) => void;
}

export function LayoutRenderer({ layout, renderTerminal, onLayoutChange }: LayoutRendererProps) {
  if (layout.type === 'terminal') {
    return <>{renderTerminal(layout.tabId)}</>;
  }

  const direction: SplitDirection = layout.type === 'split-h' ? 'horizontal' : 'vertical';

  const handleResize = (sizes: [number, number]) => {
    if (onLayoutChange) {
      onLayoutChange({
        ...layout,
        sizes,
      });
    }
  };

  return (
    <SplitPane
      direction={direction}
      defaultSizes={layout.sizes}
      onResize={handleResize}
    >
      <LayoutRenderer
        layout={layout.children[0]}
        renderTerminal={renderTerminal}
        onLayoutChange={(newChild) => {
          if (onLayoutChange) {
            onLayoutChange({
              ...layout,
              children: [newChild, layout.children[1]],
            });
          }
        }}
      />
      <LayoutRenderer
        layout={layout.children[1]}
        renderTerminal={renderTerminal}
        onLayoutChange={(newChild) => {
          if (onLayoutChange) {
            onLayoutChange({
              ...layout,
              children: [layout.children[0], newChild],
            });
          }
        }}
      />
    </SplitPane>
  );
}

// Helper functions for layout manipulation
export function createSingleLayout(tabId: string): LayoutNode {
  return { type: 'terminal', tabId };
}

export function splitLayout(
  layout: LayoutNode,
  tabId: string,
  newTabId: string,
  direction: 'horizontal' | 'vertical'
): LayoutNode {
  // Find and split the terminal with the given tabId
  if (layout.type === 'terminal') {
    if (layout.tabId === tabId) {
      return {
        type: direction === 'horizontal' ? 'split-h' : 'split-v',
        children: [
          { type: 'terminal', tabId },
          { type: 'terminal', tabId: newTabId },
        ],
        sizes: [50, 50],
      };
    }
    return layout;
  }

  return {
    ...layout,
    children: [
      splitLayout(layout.children[0], tabId, newTabId, direction),
      splitLayout(layout.children[1], tabId, newTabId, direction),
    ],
  };
}

export function removeFromLayout(layout: LayoutNode, tabId: string): LayoutNode | null {
  if (layout.type === 'terminal') {
    return layout.tabId === tabId ? null : layout;
  }

  const newChildren = layout.children.map((child) =>
    removeFromLayout(child, tabId)
  );

  // If one child is removed, return the other
  if (newChildren[0] === null && newChildren[1] === null) {
    return null;
  }
  if (newChildren[0] === null) {
    return newChildren[1];
  }
  if (newChildren[1] === null) {
    return newChildren[0];
  }

  return {
    ...layout,
    children: [newChildren[0], newChildren[1]],
  };
}

export function findTerminalIds(layout: LayoutNode): string[] {
  if (layout.type === 'terminal') {
    return [layout.tabId];
  }
  return [
    ...findTerminalIds(layout.children[0]),
    ...findTerminalIds(layout.children[1]),
  ];
}

export function replaceTabId(layout: LayoutNode, oldId: string, newId: string): LayoutNode {
  if (layout.type === 'terminal') {
    return layout.tabId === oldId ? { type: 'terminal', tabId: newId } : layout;
  }
  return {
    ...layout,
    children: [
      replaceTabId(layout.children[0], oldId, newId),
      replaceTabId(layout.children[1], oldId, newId),
    ],
  };
}

export default SplitPane;
