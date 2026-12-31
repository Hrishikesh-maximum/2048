import React from 'react';
import type { CompanionId } from '../types/settings';

interface AnimalAvatarProps {
  id: CompanionId;
  size?: number;
  className?: string;
}

export const AnimalAvatar: React.FC<AnimalAvatarProps> = ({
  id,
  size = 32,
  className = '',
}) => {
  switch (id) {
    case 'barnaby':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          aria-hidden="true"
          className={className}
        >
          <circle cx="20" cy="21" r="16" fill="#92400e" />
          <polygon points="8,11 13,5 15,13" fill="#78350f" />
          <polygon points="32,11 27,5 25,13" fill="#78350f" />
          <circle cx="14.5" cy="19.5" r="6" fill="#fef3c7" />
          <circle cx="25.5" cy="19.5" r="6" fill="#fef3c7" />
          <circle cx="14.8" cy="19.5" r="2.7" fill="#1c1917" />
          <circle cx="25.2" cy="19.5" r="2.7" fill="#1c1917" />
          <circle cx="15.8" cy="18.3" r="0.9" fill="#ffffff" />
          <circle cx="26.2" cy="18.3" r="0.9" fill="#ffffff" />
          <polygon points="20,21 17.5,25.5 22.5,25.5" fill="#f59e0b" />
          <ellipse cx="20" cy="31" rx="8" ry="4.5" fill="#fde68a" opacity="0.85" />
        </svg>
      );
    case 'mochi':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          aria-hidden="true"
          className={className}
        >
          <polygon points="7,18 10,4 18,12" fill="#ea580c" />
          <polygon points="33,18 30,4 22,12" fill="#ea580c" />
          <polygon points="9.5,15 11.2,7.5 16,12" fill="#ffedd5" />
          <polygon points="30.5,15 28.8,7.5 24,12" fill="#ffedd5" />
          <circle cx="20" cy="22" r="14" fill="#f97316" />
          <path d="M7,23 Q13,34 20,34 Q27,34 33,23 Q26,22 20,27 Q14,22 7,23 Z" fill="#fff7ed" />
          <circle cx="14.5" cy="19.5" r="2.3" fill="#1c1917" />
          <circle cx="25.5" cy="19.5" r="2.3" fill="#1c1917" />
          <circle cx="15.3" cy="18.6" r="0.8" fill="#ffffff" />
          <circle cx="26.3" cy="18.6" r="0.8" fill="#ffffff" />
          <ellipse cx="20" cy="26.2" rx="2.6" ry="2" fill="#1c1917" />
        </svg>
      );
    case 'pebble':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          aria-hidden="true"
          className={className}
        >
          <circle cx="20" cy="21" r="15.5" fill="#1e293b" />
          <path
            d="M10,20 A6,7 0 0,1 20,16 A6,7 0 0,1 30,20 C31,29 26,35 20,35 C14,35 9,29 10,20 Z"
            fill="#f8fafc"
          />
          <circle cx="14.5" cy="20" r="2.2" fill="#0f172a" />
          <circle cx="25.5" cy="20" r="2.2" fill="#0f172a" />
          <circle cx="15.3" cy="19.1" r="0.8" fill="#ffffff" />
          <circle cx="26.3" cy="19.1" r="0.8" fill="#ffffff" />
          <circle cx="11.5" cy="23.5" r="2" fill="#fda4af" opacity="0.7" />
          <circle cx="28.5" cy="23.5" r="2" fill="#fda4af" opacity="0.7" />
          <polygon points="16.8,23.2 23.2,23.2 20,27.2" fill="#f59e0b" />
        </svg>
      );
    case 'biscuit':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          aria-hidden="true"
          className={className}
        >
          <polygon points="7,17 11,5 17,12" fill="#d97706" />
          <polygon points="33,17 29,5 23,12" fill="#d97706" />
          <circle cx="20" cy="22" r="14" fill="#f59e0b" />
          <ellipse cx="20" cy="27" rx="10" ry="7.5" fill="#fef3c7" />
          <ellipse cx="14.5" cy="16.5" rx="2.1" ry="1.2" fill="#fef3c7" />
          <ellipse cx="25.5" cy="16.5" rx="2.1" ry="1.2" fill="#fef3c7" />
          <circle cx="14.5" cy="20.2" r="2.2" fill="#1c1917" />
          <circle cx="25.5" cy="20.2" r="2.2" fill="#1c1917" />
          <circle cx="15.2" cy="19.3" r="0.8" fill="#ffffff" />
          <circle cx="26.2" cy="19.3" r="0.8" fill="#ffffff" />
          <ellipse cx="20" cy="24.5" rx="2.5" ry="1.9" fill="#1c1917" />
          <path d="M17.5,28 Q20,30.5 22.5,28" fill="none" stroke="#78350f" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'olive':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          aria-hidden="true"
          className={className}
        >
          <polygon points="8,18 10,5 17,12" fill="#334155" />
          <polygon points="32,18 30,5 23,12" fill="#334155" />
          <polygon points="10.2,15 11.4,8.2 15.6,12" fill="#f9a8d4" />
          <polygon points="29.8,15 28.6,8.2 24.4,12" fill="#f9a8d4" />
          <circle cx="20" cy="22" r="14" fill="#334155" />
          <ellipse cx="20" cy="27.5" rx="8.5" ry="6" fill="#f1f5f9" />
          <circle cx="14.5" cy="20" r="2.5" fill="#4ade80" />
          <circle cx="25.5" cy="20" r="2.5" fill="#4ade80" />
          <ellipse cx="14.5" cy="20" rx="1.1" ry="1.9" fill="#0f172a" />
          <ellipse cx="25.5" cy="20" rx="1.1" ry="1.9" fill="#0f172a" />
          <polygon points="18.3,24.5 21.7,24.5 20,26.6" fill="#f472b6" />
        </svg>
      );
  }
};
