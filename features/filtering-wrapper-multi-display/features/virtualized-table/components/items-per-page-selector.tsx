"use client";

import React from "react";

export interface ItemsPerPageSelectorProps {
  value: number;
  options: number[];
  onChange: (size: number) => void;
  disabled?: boolean;
}

export function ItemsPerPageSelector({
  value,
  options,
  onChange,
  disabled = false,
}: ItemsPerPageSelectorProps) {
  if (!options.length) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-1"
      role="group"
      aria-label="Items per page"
    >
      <span className="text-xs text-gray-500 mr-1">Per page</span>
      {options.map((n) => {
        const isActive = value === n;
        return (
          <button
            key={n}
            type="button"
            disabled={disabled}
            onClick={() => onChange(n)}
            className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors ${
              isActive
                ? "bg-primary text-white border-primary"
                : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50 dark:bg-background dark:text-foreground dark:border-border"
            } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
            aria-pressed={isActive}
            aria-label={`${n} items per page`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
