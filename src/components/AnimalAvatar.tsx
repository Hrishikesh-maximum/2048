import React, { useEffect, useState } from 'react';
import type { CompanionId } from '../types/settings';
import { getCompanionBodyType, type CompanionMood } from '../utils/companions';

interface AnimalAvatarProps {
  id: CompanionId;
  width?: number;
  height?: number;
  animate?: boolean;
  pose?: CompanionMood;
  className?: string;
}

export const AnimalAvatar: React.FC<AnimalAvatarProps> = ({
  id,
  width = 84,
  height = 68,
  animate = true,
  pose = 'idle',
  className = '',
}) => {
  const [failedId, setFailedId] = useState<CompanionId | null>(null);
  const imgFailed = failedId === id;

  useEffect(() => {
    if (typeof Image !== 'function') return;
    let active = true;
    const probe = new Image();
    probe.onload = () => {
      if (active) setFailedId(null);
    };
    probe.onerror = () => {
      if (active) setFailedId(id);
    };
    probe.src = `/pets/${id}.png`;
    return () => {
      active = false;
      probe.onload = null;
      probe.onerror = null;
    };
  }, [id]);

  const bodyType = getCompanionBodyType(id);

  let spriteFrameClass = 'pet-sprite-idle-static';
  if (pose === 'milestone' || pose === 'good' || pose === 'pat') {
    spriteFrameClass = 'pet-sprite-celebrate';
  } else if (pose === 'bad') {
    spriteFrameClass = 'pet-sprite-alert';
  } else if (animate) {
    spriteFrameClass =
      bodyType === 'bird-perch' ? 'pet-sprite-perch' : 'pet-sprite-gait';
  }

  const wrapperCls = [
    'relative inline-block shrink-0 select-none overflow-visible',
    animate ? 'pet-animate' : '',
    pose !== 'idle' ? `pet-pose-${pose}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      aria-hidden="true"
      data-pet-id={id}
      data-pet-pose={pose}
      className={wrapperCls}
      style={{ width, height }}
    >
      {imgFailed ? (
        <span
          data-testid={`pet-fallback-${id}`}
          className="w-full h-full rounded-xl flex items-center justify-center border text-sm font-bold"
          style={{
            backgroundColor: 'var(--surface-raised)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--accent)',
          }}
        >
          🐾 {id[0]?.toUpperCase()}
        </span>
      ) : (
        <span
          className={`block w-full h-full pet-sprite-sheet ${spriteFrameClass}`}
          style={{
            backgroundImage: `url('/pets/${id}.png')`,
          }}
        />
      )}
      {renderPoseAccent(pose)}
    </span>
  );
};

function renderPoseAccent(pose: CompanionMood): React.ReactNode {
  if (pose === 'milestone') {
    return (
      <span
        className="pet-accent-pop absolute -top-1.5 -right-1 text-[11px] font-bold leading-none pointer-events-none select-none"
        style={{ color: '#f59e0b', textShadow: '0 1px 2px rgba(0,0,0,0.35)' }}
      >
        ★
      </span>
    );
  }
  if (pose === 'good') {
    return (
      <span
        className="pet-accent-pop absolute -top-1 -right-0.5 text-[10px] font-bold leading-none pointer-events-none select-none"
        style={{ color: '#10b981', textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}
      >
        ✦
      </span>
    );
  }
  if (pose === 'pat') {
    return (
      <span
        className="pet-accent-pop absolute -top-1.5 -right-0.5 text-[11px] font-bold leading-none pointer-events-none select-none"
        style={{ color: '#fb7185', textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}
      >
        ♥
      </span>
    );
  }
  if (pose === 'bad') {
    return (
      <span
        className="pet-accent-pop absolute -top-1 -right-1 px-1 rounded-full text-[9px] font-bold leading-tight pointer-events-none select-none"
        style={{
          backgroundColor: 'var(--accent)',
          color: '#ffffff',
        }}
      >
        !
      </span>
    );
  }
  return null;
}
