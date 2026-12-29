import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`skeleton-shimmer rounded-lg ${className}`}
  />
);

export const SkeletonLeaderboardRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-2" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={`sk-row-${i}`}
        className="surface-subtle flex items-center justify-between gap-2.5 h-11 px-3 rounded-xl"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <SkeletonBlock className="w-6 h-6 rounded-md shrink-0" />
          <div className="space-y-1.5 flex-1 min-w-0">
            <SkeletonBlock className="h-3 w-28 max-w-[70%]" />
            <SkeletonBlock className="h-2.5 w-16" />
          </div>
        </div>
        <SkeletonBlock className="h-6 w-14 rounded-md shrink-0" />
      </div>
    ))}
  </div>
);
