import React from 'react';

interface ToggleRowProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export const SettingToggleRow: React.FC<ToggleRowProps> = ({
  icon,
  title,
  description,
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="surface-subtle w-full min-h-11 flex items-center justify-between gap-3 p-4 rounded-xl hover:bg-[var(--surface-raised)] transition-colors duration-150 text-left cursor-pointer"
  >
    <div className="flex items-start gap-3 min-w-0">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        style={{
          backgroundColor: 'var(--surface-raised)',
          color: 'var(--text-secondary)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          {title}
        </p>
        <p className="text-xs leading-snug mt-1" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      </div>
    </div>

    <span
      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150"
      style={{
        backgroundColor: checked ? 'var(--text-primary)' : 'var(--surface-raised)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
        style={{
          backgroundColor: checked ? 'var(--bg-page)' : 'var(--text-muted)',
        }}
      />
    </span>
  </button>
);

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedRowProps<T extends string> {
  icon: React.ReactNode;
  title: string;
  description: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}

export function SettingSegmentedRow<T extends string>({
  icon,
  title,
  description,
  value,
  options,
  onChange,
}: SegmentedRowProps<T>) {
  return (
    <div className="surface-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl">
      <div className="flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--surface-raised)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {icon}
        </div>
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {title}
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            {description}
          </p>
        </div>
      </div>

      <div className="surface-raised inline-flex gap-1 p-1 rounded-xl self-end sm:self-center shrink-0">
        {options.map((option) => {
          const selected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              className="min-h-11 sm:min-h-9 px-3 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer"
              style={
                selected
                  ? {
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-page)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
