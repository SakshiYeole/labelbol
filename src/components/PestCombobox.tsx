/**
 * Searchable, accessible pest and disease dropdown combobox for LabelBol.
 * Use cases: Lets farmers quickly pick or search pests loaded from
 * approved_uses.csv for the selected crop while always keeping "other / not sure"
 * reachable, supporting full keyboard navigation and 44px touch targets.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

export interface PestComboboxProps {
  id: string;
  label: string;
  value: string;
  options: string[];
  otherOptionLabel: string;
  searchPlaceholder: string;
  noMatchesLabel: string;
  disabled?: boolean;
  onChange: (nextValue: string) => void;
}

/**
 * Formats a pest option value for display, localizing the "other / not sure" sentinel.
 */
function displayOptionText(option: string, otherOptionLabel: string): string {
  return option === 'other / not sure' ? otherOptionLabel : option;
}

/**
 * Renders a styled, keyboard-accessible searchable dropdown for pest selection.
 */
export function PestCombobox({
  id,
  label,
  value,
  options,
  otherOptionLabel,
  searchPlaceholder,
  noMatchesLabel,
  disabled = false,
  onChange,
}: PestComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return options;
    }
    return options.filter((opt) => {
      const shown = displayOptionText(opt, otherOptionLabel).toLowerCase();
      return opt.toLowerCase().includes(trimmed) || shown.includes(trimmed);
    });
  }, [options, query, otherOptionLabel]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const activeIdx = filteredOptions.indexOf(value);
      setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [isOpen, filteredOptions, value]);

  /**
   * Commits a chosen pest option and closes the popover cleanly.
   */
  function selectOption(option: string): void {
    onChange(option);
    setIsOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  /**
   * Handles ArrowUp, ArrowDown, Home, End, Enter, and Escape inside the dropdown.
   */
  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (!isOpen) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setQuery('');
      triggerRef.current?.focus();
      return;
    }

    if (filteredOptions.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex(
        (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setHighlightedIndex(filteredOptions.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) {
        selectOption(target);
      }
    }
  }

  const selectedLabel = displayOptionText(value, otherOptionLabel);

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-[var(--text-secondary)] mb-2"
      >
        {label}
      </label>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-left text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
      >
        <span className="truncate">{selectedLabel}</span>
        <svg
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          aria-hidden="true"
        >
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {isOpen && (
        <div
          onKeyDown={handleKeyDown}
          className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg"
        >
          {/* Search filter input */}
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
            <svg
              className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <circle cx="7" cy="7" r="4.75" />
              <path d="m10.75 10.75 2.75 2.75" strokeLinecap="round" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightedIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>

          {/* Options listbox */}
          <ul
            id={listboxId}
            role="listbox"
            aria-label={label}
            className="max-h-60 overflow-y-auto py-1"
          >
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-3 text-sm text-[var(--text-muted)]">
                {noMatchesLabel}
              </li>
            ) : (
              filteredOptions.map((option, idx) => {
                const isSelected = option === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li
                    key={option}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => selectOption(option)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                      isSelected
                        ? 'bg-[var(--accent-selected-bg)] font-semibold text-[var(--accent-selected-text)]'
                        : isHighlighted
                          ? 'bg-[var(--bg-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">
                      {displayOptionText(option, otherOptionLabel)}
                    </span>
                    {isSelected && (
                      <svg
                        className="h-4 w-4 shrink-0 text-[var(--accent-selected-border)]"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path
                          d="M3.5 8.25 6.5 11.25 12.5 5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
