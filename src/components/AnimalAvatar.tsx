import React from 'react';
import type { CompanionId } from '../types/settings';

interface AnimalAvatarProps {
  id: CompanionId;
  width?: number;
  height?: number;
  animate?: boolean;
  className?: string;
}

export const AnimalAvatar: React.FC<AnimalAvatarProps> = ({
  id,
  width = 52,
  height = 44,
  animate = true,
  className = '',
}) => {
  const cls = [animate ? 'pet-animate' : '', 'overflow-visible', className]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 52"
      aria-hidden="true"
      className={cls}
    >
      {renderAnimal(id)}
    </svg>
  );
};

function renderAnimal(id: CompanionId): React.ReactNode {
  switch (id) {
    case 'barnaby':
      return (
        <g>
          {/* Seated fluffy owl body + wings + talons on perch */}
          <ellipse cx="32" cy="36" rx="13" ry="12" fill="#92400e" />
          <ellipse cx="32" cy="38" rx="8.5" ry="9" fill="#fde68a" />
          <path d="M19,32 Q15,40 21,44 L23,33 Z" fill="#78350f" />
          <path d="M45,32 Q49,40 43,44 L41,33 Z" fill="#78350f" />
          <path d="M25,47 L28,47 M26.5,45 L26.5,48 M36,47 L39,47 M37.5,45 L37.5,48" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" />
          {/* Head twists smoothly left-right */}
          <g className="pet-owl-head">
            <polygon points="21,15 24,7 28,14" fill="#78350f" />
            <polygon points="43,15 40,7 36,14" fill="#78350f" />
            <ellipse cx="32" cy="20" rx="12" ry="10.5" fill="#92400e" />
            <circle cx="27" cy="19.5" r="4.8" fill="#fef3c7" />
            <circle cx="37" cy="19.5" r="4.8" fill="#fef3c7" />
            <circle cx="27.3" cy="19.5" r="2.1" fill="#1c1917" />
            <circle cx="36.7" cy="19.5" r="2.1" fill="#1c1917" />
            <circle cx="28" cy="18.6" r="0.7" fill="#fff" />
            <circle cx="37.4" cy="18.6" r="0.7" fill="#fff" />
            <polygon points="32,21 30,24.5 34,24.5" fill="#f59e0b" />
          </g>
        </g>
      );

    case 'mochi':
      return (
        <g className="pet-fox-jump">
          {/* Curled bushy tail */}
          <path d="M40,44 Q55,41 54,28 Q50,24 44,30 Q43,38 39,42 Z" fill="#ea580c" />
          <path d="M54,28 Q55,24 50,25 Q47,27 50,31 Z" fill="#fff7ed" />
          {/* Sitting fox torso & paws */}
          <ellipse cx="30" cy="36" rx="11" ry="11.5" fill="#f97316" />
          <ellipse cx="29" cy="38" rx="6.5" ry="8" fill="#fff7ed" />
          <ellipse cx="23" cy="46.5" rx="3.4" ry="2.1" fill="#7c2d12" />
          <ellipse cx="35" cy="46.5" rx="3.4" ry="2.1" fill="#7c2d12" />
          {/* Fox head & ears */}
          <polygon points="18,17 21,5 28,13" fill="#ea580c" />
          <polygon points="40,17 37,5 30,13" fill="#ea580c" />
          <polygon points="20,15 22,8.5 26,13" fill="#ffedd5" />
          <polygon points="38,15 36,8.5 32,13" fill="#ffedd5" />
          <ellipse cx="29" cy="20.5" rx="11" ry="9.5" fill="#f97316" />
          <path d="M19,22 Q24,29 29,29 Q34,29 39,22 Q33,21 29,24.5 Q25,21 19,22 Z" fill="#fff7ed" />
          <circle cx="24.5" cy="19" r="1.9" fill="#1c1917" />
          <circle cx="33.5" cy="19" r="1.9" fill="#1c1917" />
          <ellipse cx="29" cy="24.5" rx="2.2" ry="1.6" fill="#1c1917" />
        </g>
      );

    case 'pebble':
      return (
        <g className="pet-penguin-slide">
          {/* Webbed feet */}
          <ellipse cx="25" cy="46.5" rx="4.2" ry="2.2" fill="#f59e0b" />
          <ellipse cx="39" cy="46.5" rx="4.2" ry="2.2" fill="#f59e0b" />
          {/* Tuxedo body & flippers */}
          <ellipse cx="19" cy="34" rx="4.2" ry="8.5" transform="rotate(14 19 34)" fill="#1e293b" />
          <ellipse cx="45" cy="34" rx="4.2" ry="8.5" transform="rotate(-14 45 34)" fill="#1e293b" />
          <ellipse cx="32" cy="31" rx="13.5" ry="16" fill="#1e293b" />
          <ellipse cx="32" cy="34" rx="9.5" ry="12" fill="#f8fafc" />
          {/* Head & beak */}
          <path d="M23,18 A5,6 0 0,1 32,15 A5,6 0 0,1 41,18 C41,23 37,26 32,26 C27,26 23,23 23,18 Z" fill="#f8fafc" />
          <circle cx="27" cy="18.5" r="1.9" fill="#0f172a" />
          <circle cx="37" cy="18.5" r="1.9" fill="#0f172a" />
          <circle cx="24.5" cy="21" r="1.8" fill="#fda4af" opacity="0.7" />
          <circle cx="39.5" cy="21" r="1.8" fill="#fda4af" opacity="0.7" />
          <polygon points="29,20.5 35,20.5 32,24" fill="#f59e0b" />
        </g>
      );

    case 'biscuit':
      return (
        <g>
          {/* Wagging tail */}
          <path className="pet-tail-wag" d="M40,40 Q52,32 50,24 Q46,21 43,27" fill="none" stroke="#d97706" strokeWidth="5.5" strokeLinecap="round" />
          {/* Sitting Shiba torso & paws */}
          <ellipse cx="30" cy="37" rx="11.5" ry="10.5" fill="#f59e0b" />
          <ellipse cx="29" cy="39" rx="7" ry="7.5" fill="#fef3c7" />
          <ellipse cx="23" cy="46.5" rx="3.4" ry="2.1" fill="#fef3c7" />
          <ellipse cx="35" cy="46.5" rx="3.4" ry="2.1" fill="#fef3c7" />
          {/* Sniffing head & snout */}
          <g className="pet-dog-sniff">
            <polygon points="18,16 21,6 27,12" fill="#d97706" />
            <polygon points="40,16 37,6 31,12" fill="#d97706" />
            <ellipse cx="29" cy="20" rx="11.5" ry="9.5" fill="#f59e0b" />
            <ellipse cx="29" cy="23.5" rx="7.5" ry="5.5" fill="#fef3c7" />
            <ellipse cx="25" cy="15.5" rx="1.7" ry="1" fill="#fef3c7" />
            <ellipse cx="33" cy="15.5" rx="1.7" ry="1" fill="#fef3c7" />
            <circle cx="24.5" cy="18.5" r="1.8" fill="#1c1917" />
            <circle cx="33.5" cy="18.5" r="1.8" fill="#1c1917" />
            <ellipse cx="29" cy="22.5" rx="2.2" ry="1.6" fill="#1c1917" />
          </g>
        </g>
      );

    case 'olive':
      return (
        <g>
          {/* Curled cat tail */}
          <path d="M40,45 Q53,45 53,36 Q53,30 47,33" fill="none" stroke="#334155" strokeWidth="4.8" strokeLinecap="round" />
          {/* Curled seated cat body & paws */}
          <ellipse cx="30" cy="36.5" rx="12" ry="10.5" fill="#334155" />
          <ellipse cx="29.5" cy="38.5" rx="6.5" ry="7" fill="#f1f5f9" />
          <ellipse cx="23.5" cy="46.5" rx="3.4" ry="2" fill="#f1f5f9" />
          <ellipse cx="35.5" cy="46.5" rx="3.4" ry="2" fill="#f1f5f9" />
          {/* Head with sleepy closed arcs & cute yawn */}
          <polygon points="18,18 20,7 26.5,13" fill="#334155" />
          <polygon points="40,18 38,7 31.5,13" fill="#334155" />
          <polygon points="20,15.5 21,9.5 25,13" fill="#f9a8d4" />
          <polygon points="38,15.5 37,9.5 33,13" fill="#f9a8d4" />
          <ellipse cx="29" cy="21" rx="11" ry="9.5" fill="#334155" />
          <ellipse cx="29" cy="24.5" rx="7" ry="4.8" fill="#f1f5f9" />
          {/* Sleepy curved eyes */}
          <path d="M22.5,19.5 Q24.5,21.5 26.5,19.5" fill="none" stroke="#86efac" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M31.5,19.5 Q33.5,21.5 35.5,19.5" fill="none" stroke="#86efac" strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="27.5,22.2 30.5,22.2 29,23.8" fill="#f472b6" />
          <ellipse className="pet-cat-yawn" cx="29" cy="26.2" rx="2.4" ry="1.8" fill="#fb7185" />
          {/* Floating sleep z's */}
          <text className="pet-cat-zzz" x="42" y="13" fontSize="9" fontWeight="700" fill="#a78bfa">z</text>
        </g>
      );

    case 'pippin':
      return (
        <g>
          <circle cx="44" cy="42" r="4" fill="#fff" />
          <ellipse cx="30" cy="36.5" rx="11" ry="10.5" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1.2" />
          <ellipse cx="23.5" cy="46.5" rx="3.8" ry="2.2" fill="#fce7f3" />
          <ellipse cx="36" cy="46.5" rx="3.8" ry="2.2" fill="#fce7f3" />
          {/* Tall ears, right ear wiggles */}
          <ellipse cx="24" cy="11" rx="3.5" ry="9" transform="rotate(-10 24 11)" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
          <ellipse cx="24" cy="11.5" rx="1.6" ry="5.5" transform="rotate(-10 24 11.5)" fill="#f9a8d4" />
          <g className="pet-bunny-ear">
            <ellipse cx="35" cy="11" rx="3.5" ry="9" transform="rotate(12 35 11)" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
            <ellipse cx="35" cy="11.5" rx="1.6" ry="5.5" transform="rotate(12 35 11.5)" fill="#f9a8d4" />
          </g>
          <ellipse cx="30" cy="22" rx="10.5" ry="9" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
          <circle cx="25.5" cy="21" r="1.8" fill="#1f2937" />
          <circle cx="34.5" cy="21" r="1.8" fill="#1f2937" />
          <polygon points="28.5,24 31.5,24 30,25.8" fill="#f472b6" />
        </g>
      );

    case 'koa':
      return (
        <g className="pet-koala-sway">
          <ellipse cx="32" cy="37" rx="11.5" ry="10.5" fill="#94a3b8" />
          <ellipse cx="32" cy="39" rx="6.8" ry="7.5" fill="#f1f5f9" />
          <ellipse cx="24" cy="46" rx="3.5" ry="2.2" fill="#64748b" />
          <ellipse cx="40" cy="46" rx="3.5" ry="2.2" fill="#64748b" />
          <circle cx="19" cy="17.5" r="6" fill="#94a3b8" />
          <circle cx="19" cy="17.5" r="3.2" fill="#e2e8f0" />
          <circle cx="45" cy="17.5" r="6" fill="#94a3b8" />
          <circle cx="45" cy="17.5" r="3.2" fill="#e2e8f0" />
          <ellipse cx="32" cy="21" rx="11.5" ry="9.5" fill="#94a3b8" />
          <circle cx="26.5" cy="19.5" r="1.7" fill="#0f172a" />
          <circle cx="37.5" cy="19.5" r="1.7" fill="#0f172a" />
          <ellipse cx="32" cy="22" rx="3" ry="4.2" fill="#334155" />
        </g>
      );

    case 'nori':
      return (
        <g>
          {/* Striped bushy tail */}
          <path d="M41,42 Q56,36 53,23" fill="none" stroke="#c2410c" strokeWidth="6.5" strokeLinecap="round" />
          <path d="M46,37 L50,35 M50,31 L54,28" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
          {/* Dark-legged body */}
          <ellipse cx="31" cy="37" rx="11.5" ry="10.5" fill="#ea580c" />
          <ellipse cx="31" cy="39" rx="6.5" ry="6.5" fill="#431407" />
          <ellipse cx="25" cy="46.5" rx="3.4" ry="2" fill="#1c1917" />
          <ellipse cx="37" cy="46.5" rx="3.4" ry="2" fill="#1c1917" />
          {/* Waving paw */}
          <ellipse className="pet-panda-wave" cx="18" cy="31" rx="3.2" ry="5.5" transform="rotate(-24 18 31)" fill="#1c1917" />
          {/* Head & cream cheeks */}
          <circle cx="22" cy="13" r="4.2" fill="#c2410c" />
          <circle cx="40" cy="13" r="4.2" fill="#c2410c" />
          <ellipse cx="31" cy="20" rx="11.5" ry="9.5" fill="#ea580c" />
          <ellipse cx="24" cy="22" rx="3.2" ry="2.2" fill="#fff7ed" />
          <ellipse cx="38" cy="22" rx="3.2" ry="2.2" fill="#fff7ed" />
          <ellipse cx="31" cy="24" rx="4.5" ry="3.2" fill="#fff7ed" />
          <circle cx="26.5" cy="19" r="1.8" fill="#1c1917" />
          <circle cx="35.5" cy="19" r="1.8" fill="#1c1917" />
          <circle cx="31" cy="23" r="1.6" fill="#1c1917" />
        </g>
      );

    case 'sunny':
      return (
        <g>
          <ellipse cx="26" cy="46.5" rx="4" ry="2" fill="#ea580c" />
          <ellipse cx="38" cy="46.5" rx="4" ry="2" fill="#ea580c" />
          <ellipse cx="32" cy="36" rx="12" ry="10.5" fill="#facc15" />
          <g className="pet-duck-flap">
            <ellipse cx="20" cy="34" rx="4" ry="7" transform="rotate(20 20 34)" fill="#eab308" />
            <ellipse cx="44" cy="34" rx="4" ry="7" transform="rotate(-20 44 34)" fill="#eab308" />
          </g>
          <circle cx="32" cy="19" r="10.5" fill="#fde047" />
          <path d="M30,8.5 Q32,4 35,8.5" fill="none" stroke="#eab308" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="27.5" cy="18" r="1.8" fill="#1c1917" />
          <circle cx="36.5" cy="18" r="1.8" fill="#1c1917" />
          <ellipse cx="32" cy="22" rx="4.5" ry="2.4" fill="#f97316" />
        </g>
      );

    case 'clover':
      return (
        <g>
          <ellipse cx="22" cy="46.5" rx="4.5" ry="2" fill="#15803d" />
          <ellipse cx="42" cy="46.5" rx="4.5" ry="2" fill="#15803d" />
          <ellipse cx="32" cy="35" rx="14" ry="11.5" fill="#22c55e" />
          <ellipse className="pet-frog-puff" cx="32" cy="36" rx="9.5" ry="7.5" fill="#dcfce7" />
          <ellipse cx="32" cy="24" rx="13" ry="8.5" fill="#22c55e" />
          <circle cx="24.5" cy="16" r="4.5" fill="#22c55e" />
          <circle cx="39.5" cy="16" r="4.5" fill="#22c55e" />
          <circle cx="24.5" cy="16" r="2.6" fill="#fef08a" />
          <circle cx="39.5" cy="16" r="2.6" fill="#fef08a" />
          <circle cx="24.5" cy="16" r="1.4" fill="#0f172a" />
          <circle cx="39.5" cy="16" r="1.4" fill="#0f172a" />
          <path d="M26,25.5 Q32,29 38,25.5" fill="none" stroke="#14532d" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );

    case 'hazel':
      return (
        <g>
          {/* Spiny dome */}
          <path d="M16,44 C14,22 25,13 38,17 C49,21 52,36 48,44 Z" fill="#78350f" />
          <ellipse cx="30" cy="37" rx="12" ry="9" fill="#fde68a" />
          <ellipse cx="22" cy="46.5" rx="3" ry="2" fill="#d97706" />
          <ellipse cx="35" cy="46.5" rx="3" ry="2" fill="#d97706" />
          {/* Nose-poking snout */}
          <g className="pet-hedgehog-poke">
            <ellipse cx="25" cy="28" rx="9" ry="7.5" fill="#fde68a" />
            <circle cx="23" cy="26" r="1.7" fill="#1c1917" />
            <circle cx="17" cy="29.5" r="2" fill="#1c1917" />
            <circle cx="26.5" cy="30" r="1.6" fill="#fda4af" opacity="0.7" />
          </g>
        </g>
      );

    case 'maple':
      return (
        <g>
          {/* Big bushy squirrel tail flicks */}
          <path className="pet-squirrel-flick" d="M39,43 Q57,38 55,19 Q53,9 43,14 Q38,22 42,31" fill="#b45309" />
          {/* Seated torso + paws + acorn */}
          <ellipse cx="29" cy="37" rx="10.5" ry="10.5" fill="#d97706" />
          <ellipse cx="27.5" cy="38.5" rx="5.5" ry="7" fill="#fef3c7" />
          <ellipse cx="24" cy="46.5" rx="3.4" ry="2" fill="#b45309" />
          <ellipse cx="34" cy="46.5" rx="3.4" ry="2" fill="#b45309" />
          <circle cx="22.5" cy="35" r="3.2" fill="#92400e" />
          <path d="M19.5,33.5 L25.5,33.5" stroke="#451a03" strokeWidth="2.2" strokeLinecap="round" />
          {/* Squirrel head */}
          <polygon points="21,15 22.5,6 27,13" fill="#b45309" />
          <polygon points="35,15 36.5,6 31,13" fill="#b45309" />
          <ellipse cx="29" cy="21" rx="9.5" ry="8.5" fill="#d97706" />
          <circle cx="25" cy="19.5" r="1.8" fill="#1c1917" />
          <circle cx="32.5" cy="19.5" r="1.8" fill="#1c1917" />
          <circle cx="27.5" cy="23.5" r="1.5" fill="#1c1917" />
        </g>
      );

    case 'miso':
      return (
        <g>
          <path d="M40,45 Q55,44 53,36" fill="none" stroke="#0369a1" strokeWidth="4.8" strokeLinecap="round" />
          <ellipse cx="31" cy="37" rx="11.5" ry="10.5" fill="#78716c" />
          <ellipse cx="31" cy="38" rx="6.5" ry="8" fill="#e7e5e4" />
          <ellipse cx="24" cy="46.5" rx="3.5" ry="2" fill="#57534e" />
          <ellipse cx="38" cy="46.5" rx="3.5" ry="2" fill="#57534e" />
          <g className="pet-otter-clap">
            <ellipse cx="26.5" cy="35" rx="2.6" ry="3.8" fill="#57534e" />
            <ellipse cx="35.5" cy="35" rx="2.6" ry="3.8" fill="#57534e" />
          </g>
          <circle cx="22" cy="15" r="3" fill="#78716c" />
          <circle cx="40" cy="15" r="3" fill="#78716c" />
          <ellipse cx="31" cy="20.5" rx="10.5" ry="8.8" fill="#78716c" />
          <ellipse cx="31" cy="23.5" rx="6" ry="4.2" fill="#e7e5e4" />
          <circle cx="26" cy="19.2" r="1.8" fill="#1c1917" />
          <circle cx="36" cy="19.2" r="1.8" fill="#1c1917" />
          <polygon points="29,22 33,22 31,24" fill="#1c1917" />
        </g>
      );

    case 'bramble':
      return (
        <g>
          <ellipse cx="32" cy="37" rx="12.5" ry="10.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M21,31 Q32,35 43,31" stroke="#1e293b" strokeWidth="5.5" fill="none" strokeLinecap="round" />
          <ellipse cx="24" cy="46.5" rx="4" ry="2.2" fill="#1e293b" />
          <ellipse cx="40" cy="46.5" rx="4" ry="2.2" fill="#1e293b" />
          {/* Little green bamboo stalk */}
          <line x1="41" y1="42" x2="46" y2="27" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" />
          <g className="pet-bear-nod">
            <circle cx="22" cy="12.5" r="4" fill="#1e293b" />
            <circle cx="42" cy="12.5" r="4" fill="#1e293b" />
            <ellipse cx="32" cy="20.5" rx="11.5" ry="9.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
            <ellipse cx="26.5" cy="20" rx="3.3" ry="2.5" transform="rotate(-18 26.5 20)" fill="#1e293b" />
            <ellipse cx="37.5" cy="20" rx="3.3" ry="2.5" transform="rotate(18 37.5 20)" fill="#1e293b" />
            <circle cx="26.8" cy="19.8" r="1.1" fill="#fff" />
            <circle cx="37.2" cy="19.8" r="1.1" fill="#fff" />
            <ellipse cx="32" cy="24" rx="2.2" ry="1.5" fill="#1e293b" />
          </g>
        </g>
      );
  }
}
