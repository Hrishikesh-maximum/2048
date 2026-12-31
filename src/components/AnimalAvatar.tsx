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
  width = 58,
  height = 48,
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
      viewBox="0 0 68 54"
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
          {/* Natural board-rim contact shadow */}
          <ellipse cx="34" cy="48.5" rx="14" ry="2.6" fill="rgba(0,0,0,0.22)" />
          {/* Seated owl body & wings resting on ledge */}
          <ellipse cx="34" cy="36" rx="13" ry="12" fill="#92400e" />
          <ellipse cx="34" cy="38" rx="8.5" ry="9" fill="#fde68a" />
          <path d="M21,32 Q16,40 22,45 L25,33 Z" fill="#78350f" />
          <path d="M47,32 Q52,40 46,45 L43,33 Z" fill="#78350f" />
          {/* Tail feathers & talons gripping slightly over the board edge */}
          <path d="M29,46 L39,46 L36,51.5 L32,51.5 Z" fill="#78350f" />
          <path
            d="M27,47 L30,47 M28.5,45.5 L28.5,49.5 M38,47 L41,47 M39.5,45.5 L39.5,49.5"
            stroke="#f59e0b"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <g className="pet-owl-head">
            <polygon points="23,15 26,6 30,14" fill="#78350f" />
            <polygon points="45,15 42,6 38,14" fill="#78350f" />
            <ellipse cx="34" cy="20" rx="12" ry="10.5" fill="#92400e" />
            <circle cx="29" cy="19.5" r="4.8" fill="#fef3c7" />
            <circle cx="39" cy="19.5" r="4.8" fill="#fef3c7" />
            <g className="pet-eye-blink">
              <circle cx="29.3" cy="19.5" r="2.1" fill="#1c1917" />
              <circle cx="38.7" cy="19.5" r="2.1" fill="#1c1917" />
              <circle cx="30" cy="18.6" r="0.7" fill="#fff" />
              <circle cx="39.4" cy="18.6" r="0.7" fill="#fff" />
            </g>
            <polygon points="34,21 32,24.5 36,24.5" fill="#f59e0b" />
          </g>
        </g>
      );

    case 'mochi':
      return (
        <g>
          {/* Dynamic jump shadow on board edge */}
          <ellipse className="pet-shadow-hop" cx="31" cy="48.5" rx="13" ry="2.6" fill="rgba(0,0,0,0.22)" />
          <g className="pet-fox-jump">
            <path d="M41,44 Q58,41 56,28 Q52,24 46,30 Q45,38 40,42 Z" fill="#ea580c" />
            <path d="M56,28 Q57,24 52,25 Q49,27 52,31 Z" fill="#fff7ed" />
            <ellipse cx="31" cy="36" rx="11" ry="11.5" fill="#f97316" />
            <ellipse cx="30" cy="38" rx="6.5" ry="8" fill="#fff7ed" />
            <ellipse cx="24" cy="46.8" rx="3.6" ry="2.3" fill="#7c2d12" />
            <ellipse cx="36" cy="46.8" rx="3.6" ry="2.3" fill="#7c2d12" />
            <polygon points="19,17 22,4.5 29,13" fill="#ea580c" />
            <polygon points="41,17 38,4.5 31,13" fill="#ea580c" />
            <polygon points="21,15 23,8 27,13" fill="#ffedd5" />
            <polygon points="39,15 37,8 33,13" fill="#ffedd5" />
            <ellipse cx="30" cy="20.5" rx="11" ry="9.5" fill="#f97316" />
            <path d="M20,22 Q25,29 30,29 Q35,29 40,22 Q34,21 30,24.5 Q26,21 20,22 Z" fill="#fff7ed" />
            <g className="pet-eye-blink">
              <circle cx="25.5" cy="19" r="1.9" fill="#1c1917" />
              <circle cx="34.5" cy="19" r="1.9" fill="#1c1917" />
            </g>
            <ellipse cx="30" cy="24.5" rx="2.2" ry="1.6" fill="#1c1917" />
          </g>
        </g>
      );

    case 'pebble':
      return (
        <g className="pet-penguin-slide">
          <ellipse cx="34" cy="48.5" rx="14" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <ellipse cx="27" cy="47.2" rx="4.5" ry="2.4" fill="#f59e0b" />
          <ellipse cx="41" cy="47.2" rx="4.5" ry="2.4" fill="#f59e0b" />
          <ellipse cx="21" cy="34" rx="4.2" ry="8.5" transform="rotate(14 21 34)" fill="#1e293b" />
          <ellipse cx="47" cy="34" rx="4.2" ry="8.5" transform="rotate(-14 47 34)" fill="#1e293b" />
          <ellipse cx="34" cy="31" rx="13.5" ry="16" fill="#1e293b" />
          <ellipse cx="34" cy="34" rx="9.5" ry="12" fill="#f8fafc" />
          <path d="M25,18 A5,6 0 0,1 34,15 A5,6 0 0,1 43,18 C43,23 39,26 34,26 C29,26 25,23 25,18 Z" fill="#f8fafc" />
          <g className="pet-eye-blink">
            <circle cx="29" cy="18.5" r="1.9" fill="#0f172a" />
            <circle cx="39" cy="18.5" r="1.9" fill="#0f172a" />
          </g>
          <circle cx="26.5" cy="21" r="1.8" fill="#fda4af" opacity="0.7" />
          <circle cx="41.5" cy="21" r="1.8" fill="#fda4af" opacity="0.7" />
          <polygon points="31,20.5 37,20.5 34,24" fill="#f59e0b" />
        </g>
      );

    case 'biscuit':
      return (
        <g>
          <ellipse cx="32" cy="48.5" rx="14" ry="2.6" fill="rgba(0,0,0,0.22)" />
          <path className="pet-tail-wag" d="M42,40 Q55,32 53,24 Q49,21 46,27" fill="none" stroke="#d97706" strokeWidth="5.5" strokeLinecap="round" />
          <ellipse cx="32" cy="37" rx="11.5" ry="10.5" fill="#f59e0b" />
          <ellipse cx="31" cy="39" rx="7" ry="7.5" fill="#fef3c7" />
          {/* Seated paws gripping top border */}
          <ellipse cx="24" cy="47.2" rx="3.7" ry="2.4" fill="#fef3c7" />
          <ellipse cx="36" cy="47.2" rx="3.7" ry="2.4" fill="#fef3c7" />
          <g className="pet-dog-sniff">
            <polygon points="19,16 22,5.5 28,12" fill="#d97706" />
            <polygon points="41,16 38,5.5 32,12" fill="#d97706" />
            <ellipse cx="30" cy="20" rx="11.5" ry="9.5" fill="#f59e0b" />
            <ellipse cx="30" cy="23.5" rx="7.5" ry="5.5" fill="#fef3c7" />
            <ellipse cx="26" cy="15.5" rx="1.7" ry="1" fill="#fef3c7" />
            <ellipse cx="34" cy="15.5" rx="1.7" ry="1" fill="#fef3c7" />
            <circle cx="25.5" cy="18.5" r="1.8" fill="#1c1917" />
            <circle cx="34.5" cy="18.5" r="1.8" fill="#1c1917" />
            <ellipse cx="30" cy="22.5" rx="2.3" ry="1.7" fill="#1c1917" />
          </g>
        </g>
      );

    case 'olive':
      return (
        <g>
          <ellipse cx="32" cy="48.5" rx="15" ry="2.6" fill="rgba(0,0,0,0.22)" />
          {/* Long cat tail draping down lightly over the top rim of the board! */}
          <path
            d="M42,43 Q57,43 56,51.5 Q55,53 51,51"
            fill="none"
            stroke="#334155"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
          <ellipse cx="32" cy="36.5" rx="12.5" ry="10.5" fill="#334155" />
          <ellipse cx="31.5" cy="38.5" rx="6.8" ry="7" fill="#f1f5f9" />
          <ellipse cx="25" cy="47" rx="3.7" ry="2.3" fill="#f1f5f9" />
          <ellipse cx="37" cy="47" rx="3.7" ry="2.3" fill="#f1f5f9" />
          <polygon points="20,18 22,6.5 28.5,13" fill="#334155" />
          <polygon points="42,18 40,6.5 33.5,13" fill="#334155" />
          <polygon points="22,15.5 23,9.5 27,13" fill="#f9a8d4" />
          <polygon points="40,15.5 39,9.5 35,13" fill="#f9a8d4" />
          <ellipse cx="31" cy="21" rx="11" ry="9.5" fill="#334155" />
          <ellipse cx="31" cy="24.5" rx="7" ry="4.8" fill="#f1f5f9" />
          <path d="M24.5,19.5 Q26.5,21.5 28.5,19.5" fill="none" stroke="#86efac" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M33.5,19.5 Q35.5,21.5 37.5,19.5" fill="none" stroke="#86efac" strokeWidth="1.9" strokeLinecap="round" />
          <polygon points="29.5,22.2 32.5,22.2 31,23.8" fill="#f472b6" />
          <ellipse className="pet-cat-yawn" cx="31" cy="26.2" rx="2.5" ry="1.9" fill="#fb7185" />
          <text className="pet-cat-zzz" x="44" y="13" fontSize="9.5" fontWeight="700" fill="#a78bfa">z</text>
        </g>
      );

    case 'pippin':
      return (
        <g>
          <ellipse className="pet-shadow-hop" cx="32" cy="48.5" rx="13" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <g className="pet-fox-jump">
            <circle cx="46" cy="42" r="4.2" fill="#fff" />
            <ellipse cx="32" cy="36.5" rx="11" ry="10.5" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1.2" />
            <ellipse cx="25.5" cy="47" rx="4" ry="2.3" fill="#fce7f3" />
            <ellipse cx="38" cy="47" rx="4" ry="2.3" fill="#fce7f3" />
            <ellipse cx="26" cy="11" rx="3.5" ry="9" transform="rotate(-10 26 11)" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
            <ellipse cx="26" cy="11.5" rx="1.6" ry="5.5" transform="rotate(-10 26 11.5)" fill="#f9a8d4" />
            <g className="pet-bunny-ear">
              <ellipse cx="37" cy="11" rx="3.5" ry="9" transform="rotate(12 37 11)" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
              <ellipse cx="37" cy="11.5" rx="1.6" ry="5.5" transform="rotate(12 37 11.5)" fill="#f9a8d4" />
            </g>
            <ellipse cx="32" cy="22" rx="10.5" ry="9" fill="#fef2f2" stroke="#fbcfe8" strokeWidth="1" />
            <g className="pet-eye-blink">
              <circle cx="27.5" cy="21" r="1.8" fill="#1f2937" />
              <circle cx="36.5" cy="21" r="1.8" fill="#1f2937" />
            </g>
            <polygon points="30.5,24 33.5,24 32,25.8" fill="#f472b6" />
          </g>
        </g>
      );

    case 'koa':
      return (
        <g>
          <ellipse cx="34" cy="48.5" rx="14" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <g className="pet-koala-sway">
            <ellipse cx="34" cy="37" rx="11.5" ry="10.5" fill="#94a3b8" />
            <ellipse cx="34" cy="39" rx="6.8" ry="7.5" fill="#f1f5f9" />
            <ellipse cx="26" cy="47.2" rx="3.7" ry="2.4" fill="#64748b" />
            <ellipse cx="42" cy="47.2" rx="3.7" ry="2.4" fill="#64748b" />
            <circle cx="21" cy="17.5" r="6" fill="#94a3b8" />
            <circle cx="21" cy="17.5" r="3.2" fill="#e2e8f0" />
            <circle cx="47" cy="17.5" r="6" fill="#94a3b8" />
            <circle cx="47" cy="17.5" r="3.2" fill="#e2e8f0" />
            <ellipse cx="34" cy="21" rx="11.5" ry="9.5" fill="#94a3b8" />
            <g className="pet-eye-blink">
              <circle cx="28.5" cy="19.5" r="1.7" fill="#0f172a" />
              <circle cx="39.5" cy="19.5" r="1.7" fill="#0f172a" />
            </g>
            <ellipse cx="34" cy="22" rx="3" ry="4.2" fill="#334155" />
          </g>
        </g>
      );

    case 'nori':
      return (
        <g>
          <ellipse cx="33" cy="48.5" rx="14" ry="2.6" fill="rgba(0,0,0,0.22)" />
          <path d="M43,43 Q60,39 56,24" fill="none" stroke="#c2410c" strokeWidth="6.5" strokeLinecap="round" />
          <path d="M48,38 L52,36 M52,31 L56,28" stroke="#1c1917" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="33" cy="37" rx="11.5" ry="10.5" fill="#ea580c" />
          <ellipse cx="33" cy="39" rx="6.5" ry="6.5" fill="#431407" />
          <ellipse cx="27" cy="47.2" rx="3.6" ry="2.3" fill="#1c1917" />
          <ellipse cx="39" cy="47.2" rx="3.6" ry="2.3" fill="#1c1917" />
          <ellipse className="pet-panda-wave" cx="20" cy="31" rx="3.2" ry="5.5" transform="rotate(-24 20 31)" fill="#1c1917" />
          <circle cx="24" cy="13" r="4.2" fill="#c2410c" />
          <circle cx="42" cy="13" r="4.2" fill="#c2410c" />
          <ellipse cx="33" cy="20" rx="11.5" ry="9.5" fill="#ea580c" />
          <ellipse cx="26" cy="22" rx="3.2" ry="2.2" fill="#fff7ed" />
          <ellipse cx="40" cy="22" rx="3.2" ry="2.2" fill="#fff7ed" />
          <ellipse cx="33" cy="24" rx="4.5" ry="3.2" fill="#fff7ed" />
          <g className="pet-eye-blink">
            <circle cx="28.5" cy="19" r="1.8" fill="#1c1917" />
            <circle cx="37.5" cy="19" r="1.8" fill="#1c1917" />
          </g>
          <circle cx="33" cy="23" r="1.6" fill="#1c1917" />
        </g>
      );

    case 'sunny':
      return (
        <g>
          <ellipse className="pet-shadow-hop" cx="34" cy="48.5" rx="13" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <g className="pet-duck-flap">
            <ellipse cx="28" cy="47.2" rx="4.2" ry="2.2" fill="#ea580c" />
            <ellipse cx="40" cy="47.2" rx="4.2" ry="2.2" fill="#ea580c" />
            <ellipse cx="34" cy="36" rx="12" ry="10.5" fill="#facc15" />
            <ellipse cx="22" cy="34" rx="4" ry="7" transform="rotate(20 22 34)" fill="#eab308" />
            <ellipse cx="46" cy="34" rx="4" ry="7" transform="rotate(-20 46 34)" fill="#eab308" />
            <circle cx="34" cy="19" r="10.5" fill="#fde047" />
            <path d="M32,8.5 Q34,4 37,8.5" fill="none" stroke="#eab308" strokeWidth="2.2" strokeLinecap="round" />
            <g className="pet-eye-blink">
              <circle cx="29.5" cy="18" r="1.8" fill="#1c1917" />
              <circle cx="38.5" cy="18" r="1.8" fill="#1c1917" />
            </g>
            <ellipse cx="34" cy="22" rx="4.5" ry="2.4" fill="#f97316" />
          </g>
        </g>
      );

    case 'clover':
      return (
        <g>
          <ellipse className="pet-shadow-hop" cx="34" cy="48.5" rx="14" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <g className="pet-fox-jump">
            <ellipse cx="24" cy="47.2" rx="4.8" ry="2.2" fill="#15803d" />
            <ellipse cx="44" cy="47.2" rx="4.8" ry="2.2" fill="#15803d" />
            <ellipse cx="34" cy="35" rx="14" ry="11.5" fill="#22c55e" />
            <ellipse className="pet-frog-puff" cx="34" cy="36" rx="9.5" ry="7.5" fill="#dcfce7" />
            <ellipse cx="34" cy="24" rx="13" ry="8.5" fill="#22c55e" />
            <circle cx="26.5" cy="16" r="4.5" fill="#22c55e" />
            <circle cx="41.5" cy="16" r="4.5" fill="#22c55e" />
            <circle cx="26.5" cy="16" r="2.6" fill="#fef08a" />
            <circle cx="41.5" cy="16" r="2.6" fill="#fef08a" />
            <circle cx="26.5" cy="16" r="1.4" fill="#0f172a" />
            <circle cx="41.5" cy="16" r="1.4" fill="#0f172a" />
            <path d="M28,25.5 Q34,29 40,25.5" fill="none" stroke="#14532d" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        </g>
      );

    case 'hazel':
      return (
        <g>
          <ellipse cx="34" cy="48.5" rx="15" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <path d="M18,44 C16,22 27,13 40,17 C51,21 54,36 50,44 Z" fill="#78350f" />
          <ellipse cx="32" cy="37" rx="12" ry="9" fill="#fde68a" />
          <ellipse cx="24" cy="47.2" rx="3.3" ry="2.2" fill="#d97706" />
          <ellipse cx="37" cy="47.2" rx="3.3" ry="2.2" fill="#d97706" />
          <g className="pet-hedgehog-poke">
            <ellipse cx="27" cy="28" rx="9" ry="7.5" fill="#fde68a" />
            <circle cx="25" cy="26" r="1.7" fill="#1c1917" />
            <circle cx="19" cy="29.5" r="2" fill="#1c1917" />
            <circle cx="28.5" cy="30" r="1.6" fill="#fda4af" opacity="0.7" />
          </g>
        </g>
      );

    case 'maple':
      return (
        <g>
          <ellipse cx="33" cy="48.5" rx="14" ry="2.5" fill="rgba(0,0,0,0.22)" />
          <path className="pet-squirrel-flick" d="M41,44 Q59,40 57,19 Q55,9 45,14 Q40,22 44,32" fill="#b45309" />
          <ellipse cx="31" cy="37" rx="10.5" ry="10.5" fill="#d97706" />
          <ellipse cx="29.5" cy="38.5" rx="5.5" ry="7" fill="#fef3c7" />
          <ellipse cx="26" cy="47.2" rx="3.6" ry="2.2" fill="#b45309" />
          <ellipse cx="36" cy="47.2" rx="3.6" ry="2.2" fill="#b45309" />
          <circle cx="24.5" cy="35" r="3.2" fill="#92400e" />
          <path d="M21.5,33.5 L27.5,33.5" stroke="#451a03" strokeWidth="2.2" strokeLinecap="round" />
          <polygon points="23,15 24.5,6 29,13" fill="#b45309" />
          <polygon points="37,15 38.5,6 33,13" fill="#b45309" />
          <ellipse cx="31" cy="21" rx="9.5" ry="8.5" fill="#d97706" />
          <g className="pet-eye-blink">
            <circle cx="27" cy="19.5" r="1.8" fill="#1c1917" />
            <circle cx="34.5" cy="19.5" r="1.8" fill="#1c1917" />
          </g>
          <circle cx="29.5" cy="23.5" r="1.5" fill="#1c1917" />
        </g>
      );

    case 'miso':
      return (
        <g>
          <ellipse cx="33" cy="48.5" rx="14" ry="2.5" fill="rgba(0,0,0,0.22)" />
          {/* Draped otter tail touching over edge */}
          <path d="M42,44 Q57,44 55,51" fill="none" stroke="#57534e" strokeWidth="4.8" strokeLinecap="round" />
          <ellipse cx="33" cy="37" rx="11.5" ry="10.5" fill="#78716c" />
          <ellipse cx="33" cy="38" rx="6.5" ry="8" fill="#e7e5e4" />
          <ellipse cx="26" cy="47.2" rx="3.7" ry="2.2" fill="#57534e" />
          <ellipse cx="40" cy="47.2" rx="3.7" ry="2.2" fill="#57534e" />
          <g className="pet-otter-clap">
            <ellipse cx="28.5" cy="35" rx="2.6" ry="3.8" fill="#57534e" />
            <ellipse cx="37.5" cy="35" rx="2.6" ry="3.8" fill="#57534e" />
          </g>
          <circle cx="24" cy="15" r="3" fill="#78716c" />
          <circle cx="42" cy="15" r="3" fill="#78716c" />
          <ellipse cx="33" cy="20.5" rx="10.5" ry="8.8" fill="#78716c" />
          <ellipse cx="33" cy="23.5" rx="6" ry="4.2" fill="#e7e5e4" />
          <g className="pet-eye-blink">
            <circle cx="28" cy="19.2" r="1.8" fill="#1c1917" />
            <circle cx="38" cy="19.2" r="1.8" fill="#1c1917" />
          </g>
          <polygon points="31,22 35,22 33,24" fill="#1c1917" />
        </g>
      );

    case 'bramble':
      return (
        <g>
          <ellipse cx="34" cy="48.5" rx="15" ry="2.6" fill="rgba(0,0,0,0.22)" />
          <ellipse cx="34" cy="37" rx="12.5" ry="10.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <path d="M23,31 Q34,35 45,31" stroke="#1e293b" strokeWidth="5.5" fill="none" strokeLinecap="round" />
          <ellipse cx="26" cy="47.2" rx="4.2" ry="2.3" fill="#1e293b" />
          <ellipse cx="42" cy="47.2" rx="4.2" ry="2.3" fill="#1e293b" />
          <line x1="43" y1="42" x2="48" y2="27" stroke="#22c55e" strokeWidth="2.4" strokeLinecap="round" />
          <g className="pet-bear-nod">
            <circle cx="24" cy="12.5" r="4" fill="#1e293b" />
            <circle cx="44" cy="12.5" r="4" fill="#1e293b" />
            <ellipse cx="34" cy="20.5" rx="11.5" ry="9.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
            <ellipse cx="28.5" cy="20" rx="3.3" ry="2.5" transform="rotate(-18 28.5 20)" fill="#1e293b" />
            <ellipse cx="39.5" cy="20" rx="3.3" ry="2.5" transform="rotate(18 39.5 20)" fill="#1e293b" />
            <g className="pet-eye-blink">
              <circle cx="28.8" cy="19.8" r="1.1" fill="#fff" />
              <circle cx="39.2" cy="19.8" r="1.1" fill="#fff" />
            </g>
            <ellipse cx="34" cy="24" rx="2.2" ry="1.5" fill="#1e293b" />
          </g>
        </g>
      );
  }
}
