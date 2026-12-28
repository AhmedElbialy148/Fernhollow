"use client";

import React, { useState, ReactNode } from "react";
import { LucideIcon } from "lucide-react";

interface CollapsibleCardProps {
  headerText: string;
  leftIcon?: LucideIcon;
  rightIcon?: LucideIcon;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  variant?: 'default' | 'sm';
  /** When true, hides the scrollbar in the content area (default: false) */
  hideScrollbar?: boolean;
}

const CollapsibleCard = ({ 
  headerText, 
  leftIcon, 
  rightIcon, 
  children, 
  defaultOpen = true,
  className = "",
  variant = 'default',
  hideScrollbar = false
}: CollapsibleCardProps) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  // Variant-based styling
  const isSmall = variant === 'sm';
  // Section headings, not page titles — a small uppercase label reads as structure and keeps
  // the eye on the data. These previously matched the body text size in semibold, which made
  // a drawer of three cards look like three stacked pages.
  const headerTextSize = isSmall
    ? 'text-[11px] uppercase tracking-wider'
    : 'text-xs uppercase tracking-wider';
  const iconSize = isSmall ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const childrenPadding = isSmall ? '' : 'p-4';
  const HeaderPadding = isSmall ? 'px-3 py-2' : 'px-4 py-2.5';

  return (
    <div className={`w-full rounded-[5px] overflow-hidden border border-foreground/10 ${className}`}>
      {/* Header */}
      <div 
        className={`${HeaderPadding} cursor-pointer hover:bg-tertiary/40 dark:hover:bg-tertiary/40 bg-tertiary/20 dark:bg-tertiary/15 text-tertiary 
          backdrop-blur-sm transition-all duration-300 ease-in-out
         ${isOpen ? "" : ""}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {leftIcon && (() => {
              const LeftIcon = leftIcon;
              return (
                <span className="flex-shrink-0">
                  <LeftIcon className={iconSize} />
                </span>
              );
            })()}
            <h3 className={`font-semibold ${headerTextSize}`}>{headerText}</h3>
          </div>
          {rightIcon && (() => {
            const RightIcon = rightIcon;
            return (
              <span className={`transition-transform duration-300 flex-shrink-0 ${isOpen ? "rotate-180" : ""}`}>
                <RightIcon className={iconSize} />
              </span>
            );
          })()}
        </div>
      </div>

      {/* Collapsible Content */}
      <div className={`grid transition-all duration-300 ease-in-out
      bg-[rgba(0,0,0,0.025)] dark:bg-foreground/5 text-foreground/90 dark:text-foreground/90 backdrop-blur-sm
        
      ${
        isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      }`}>
        <div className={`${isSmall ? 'max-h-[500px] overflow-y-auto' : ''} ${hideScrollbar ? '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : ''}`}>
          <div className={childrenPadding}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CollapsibleCard;