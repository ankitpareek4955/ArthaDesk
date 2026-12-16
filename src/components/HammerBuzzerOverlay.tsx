import { useEffect, useRef, useState } from "react";

interface HammerBuzzerOverlayProps {
  enabled: boolean;
}

interface BurstItem {
  id: number;
  x: number;
  y: number;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Schedules a punchy impact thud + arcade desk buzzer right at the 220ms hammer impact frame.
 */
function playHammerBuzzerSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const impactTime = ctx.currentTime + 0.22;

    // 1. Low impact thud
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thudOsc.type = "triangle";
    thudOsc.frequency.setValueAtTime(165, impactTime);
    thudOsc.frequency.exponentialRampToValueAtTime(48, impactTime + 0.11);

    thudGain.gain.setValueAtTime(0.0001, impactTime);
    thudGain.gain.linearRampToValueAtTime(0.24, impactTime + 0.012);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.13);

    thudOsc.connect(thudGain);
    thudGain.connect(ctx.destination);
    thudOsc.start(impactTime);
    thudOsc.stop(impactTime + 0.14);

    // 2. Crisp dual-tone arcade desk buzzer
    const buzzFilter = ctx.createBiquadFilter();
    buzzFilter.type = "lowpass";
    buzzFilter.frequency.setValueAtTime(980, impactTime);

    const buzzGain = ctx.createGain();
    buzzGain.gain.setValueAtTime(0.0001, impactTime);
    buzzGain.gain.linearRampToValueAtTime(0.11, impactTime + 0.015);
    buzzGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.19);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = "sawtooth";
    oscB.type = "square";
    oscA.frequency.setValueAtTime(220, impactTime);
    oscB.frequency.setValueAtTime(294, impactTime);

    oscA.connect(buzzFilter);
    oscB.connect(buzzFilter);
    buzzFilter.connect(buzzGain);
    buzzGain.connect(ctx.destination);

    oscA.start(impactTime);
    oscB.start(impactTime);
    oscA.stop(impactTime + 0.2);
    oscB.stop(impactTime + 0.2);
  } catch {
    // Ignore autoplay/AudioContext restrictions gracefully
  }
}

function isIconClickTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;

  // Exclude large Recharts chart surfaces so hovering/clicking charts doesn't trigger
  if (target.closest(".recharts-surface")) return null;

  const directSvgOrLucide = target.closest(
    "svg, [data-lucide], .lucide",
  ) as HTMLElement | null;
  if (directSvgOrLucide) return directSvgOrLucide;

  const interactiveWithIcon = target.closest(
    "button, a",
  ) as HTMLElement | null;
  if (
    interactiveWithIcon &&
    interactiveWithIcon.querySelector("svg:not(.recharts-surface)")
  ) {
    return interactiveWithIcon;
  }

  return null;
}

function clampToViewport(rawX: number, rawY: number, el: HTMLElement) {
  const pad = 80;
  let x = rawX;
  let y = rawY;

  // Handle keyboard-triggered clicks (clientX/Y === 0) using element center
  if (x === 0 && y === 0) {
    const rect = el.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  }

  const maxX = Math.max(pad, window.innerWidth - pad);
  const maxY = Math.max(pad, window.innerHeight - pad);

  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

export function HammerBuzzerOverlay({ enabled }: HammerBuzzerOverlayProps) {
  const [bursts, setBursts] = useState<BurstItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!enabled) return;

    const handleCaptureClick = (e: MouseEvent) => {
      const matched = isIconClickTarget(e.target);
      if (!matched) return;

      const { x, y } = clampToViewport(e.clientX, e.clientY, matched);
      const id = nextIdRef.current++;

      setBursts((prev) => [...prev.slice(-4), { id, x, y }]);
      playHammerBuzzerSound();

      const timer = window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, 720);
      timersRef.current.push(timer);
    };

    document.addEventListener("click", handleCaptureClick, true);
    return () => {
      document.removeEventListener("click", handleCaptureClick, true);
    };
  }, [enabled]);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) {
        window.clearTimeout(t);
      }
      timersRef.current = [];
    };
  }, []);

  if (!enabled || bursts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
      aria-hidden="true"
    >
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="hb-widget pointer-events-none fixed h-[110px] w-[110px]"
          style={{ left: burst.x, top: burst.y }}
        >
          <svg
            viewBox="0 0 110 110"
            className="h-full w-full overflow-visible drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)]"
          >
            <defs>
              {/* Glossy 3D Red Dome Gradient */}
              <radialGradient id={`domeGrad-${burst.id}`} cx="42%" cy="32%" r="65%">
                <stop offset="0%" stopColor="#F87171" />
                <stop offset="45%" stopColor="#EF4444" />
                <stop offset="100%" stopColor="#991B1B" />
              </radialGradient>

              {/* Dark Metallic Buzzer Base Gradient */}
              <linearGradient id={`baseGrad-${burst.id}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1E293B" />
                <stop offset="50%" stopColor="#475569" />
                <stop offset="100%" stopColor="#0F172A" />
              </linearGradient>

              {/* Hammer Head Metallic Gradient */}
              <linearGradient id={`hammerHead-${burst.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="55%" stopColor="#94A3B8" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>

              {/* Hammer Handle Wood/Amber Gradient */}
              <linearGradient id={`hammerHandle-${burst.id}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#92400E" />
              </linearGradient>
            </defs>

            {/* Expanding Radial Shockwave Ring */}
            <ellipse
              cx="55"
              cy="68"
              rx="28"
              ry="11"
              fill="none"
              stroke="#FCA5A5"
              strokeWidth="2.5"
              className="hb-ring"
            />

            {/* 4 Impact Sparks */}
            <circle cx="42" cy="56" r="2.2" fill="#FDE047" className="hb-spark-1" />
            <circle cx="68" cy="56" r="2.2" fill="#FCA5A5" className="hb-spark-2" />
            <circle cx="38" cy="68" r="1.9" fill="#FDBA74" className="hb-spark-3" />
            <circle cx="72" cy="68" r="1.9" fill="#FDE047" className="hb-spark-4" />

            {/* Dark Metallic Buzzer Base */}
            <ellipse cx="55" cy="86" rx="34" ry="9.5" fill="#020617" fillOpacity="0.55" />
            <path
              d="M23 76 L23 83 C23 88.5 37.3 93 55 93 C72.7 93 87 88.5 87 83 L87 76 Z"
              fill={`url(#baseGrad-${burst.id})`}
              stroke="#64748B"
              strokeWidth="1"
            />
            <ellipse
              cx="55"
              cy="76"
              rx="32"
              ry="8.5"
              fill="#334155"
              stroke="#94A3B8"
              strokeWidth="1"
            />

            {/* 3D Red Dome Buzzer (compresses downward at 220ms impact) */}
            <g className="hb-dome">
              <path
                d="M31 75 C31 53 41 44 55 44 C69 44 79 53 79 75 C79 79.5 68.3 82.5 55 82.5 C41.7 82.5 31 79.5 31 75 Z"
                fill={`url(#domeGrad-${burst.id})`}
                stroke="#7F1D1D"
                strokeWidth="1"
              />
              {/* Gloss Highlight */}
              <ellipse
                cx="46"
                cy="55"
                rx="8"
                ry="4"
                transform="rotate(-22 46 55)"
                fill="#FFFFFF"
                fillOpacity="0.38"
              />
              {/* Bright Impact Flash Overlay (#FCA5A5) */}
              <path
                d="M31 75 C31 53 41 44 55 44 C69 44 79 53 79 75 C79 79.5 68.3 82.5 55 82.5 C41.7 82.5 31 79.5 31 75 Z"
                fill="#FCA5A5"
                className="hb-flash"
              />
            </g>

            {/* Animated Hammer / Gavel (top-right, swings down onto dome center) */}
            <g className="hb-hammer">
              {/* Handle */}
              <rect
                x="56"
                y="49"
                width="36"
                height="6.5"
                rx="3.25"
                fill={`url(#hammerHandle-${burst.id})`}
                stroke="#78350F"
                strokeWidth="0.9"
              />
              {/* Gavel / Hammer Head */}
              <rect
                x="44"
                y="36"
                width="17"
                height="30"
                rx="4"
                fill={`url(#hammerHead-${burst.id})`}
                stroke="#334155"
                strokeWidth="1"
              />
              {/* End Caps */}
              <rect x="42.5" y="35.5" width="20" height="4" rx="2" fill="#F1F5F9" />
              <rect x="42.5" y="62.5" width="20" height="4" rx="2" fill="#CBD5E1" />
            </g>
          </svg>
        </div>
      ))}
    </div>
  );
}
