import { useEffect, useRef, useState } from "react";

interface HammerBuzzerOverlayProps {
  enabled: boolean;
}

interface ActiveBurst {
  id: number;
  x: number;
  y: number;
  size: number;
  forced?: boolean;
}

function getMobileResponsiveStage() {
  const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
  return {
    size: isMobile ? 165 : 230,
    pad: isMobile ? 90 : 130,
  };
}

export function triggerHammerBuzzerAlert(options?: {
  x?: number;
  y?: number;
  force?: boolean;
}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("arthadesk:hammer-buzzer", {
      detail: {
        x: options?.x ?? window.innerWidth / 2,
        y: options?.y ?? Math.min(220, window.innerHeight * 0.3),
        force: options?.force ?? true,
      },
    }),
  );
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
 * Rich 3-layer Web Audio API hammer impact + warm resonant red buzzer sound
 * scheduled at the exact 340ms hammer impact frame through a shared DynamicsCompressorNode.
 */
export function playHammerBuzzerSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const impactTime = ctx.currentTime + 0.34;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, impactTime);
    compressor.knee.setValueAtTime(12, impactTime);
    compressor.ratio.setValueAtTime(4, impactTime);
    compressor.attack.setValueAtTime(0.003, impactTime);
    compressor.release.setValueAtTime(0.2, impactTime);
    compressor.connect(ctx.destination);

    // 1. Heavy Sub-Bass Hammer Thud (165Hz -> 36Hz over 240ms, 5ms attack, 260Hz LP filter)
    const thudOsc = ctx.createOscillator();
    const thudFilter = ctx.createBiquadFilter();
    const thudGain = ctx.createGain();

    thudOsc.type = "sine";
    thudOsc.frequency.setValueAtTime(165, impactTime);
    thudOsc.frequency.exponentialRampToValueAtTime(36, impactTime + 0.24);

    thudFilter.type = "lowpass";
    thudFilter.frequency.setValueAtTime(260, impactTime);

    thudGain.gain.setValueAtTime(0.0001, impactTime);
    thudGain.gain.linearRampToValueAtTime(0.6, impactTime + 0.005);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.245);

    thudOsc.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(compressor);
    thudOsc.start(impactTime);
    thudOsc.stop(impactTime + 0.26);

    // 2. Tactile Impact Click (25ms bandpass-filtered noise burst at 1100Hz)
    const noiseLen = Math.max(1, Math.ceil(ctx.sampleRate * 0.03));
    const noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      channelData[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;

    const clickFilter = ctx.createBiquadFilter();
    clickFilter.type = "bandpass";
    clickFilter.frequency.setValueAtTime(1100, impactTime);
    clickFilter.Q.setValueAtTime(1.6, impactTime);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.0001, impactTime);
    clickGain.gain.linearRampToValueAtTime(0.42, impactTime + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.025);

    noiseSrc.connect(clickFilter);
    clickFilter.connect(clickGain);
    clickGain.connect(compressor);
    noiseSrc.start(impactTime);
    noiseSrc.stop(impactTime + 0.03);

    // 3. Rich Warm Red Buzzer Tone (108Hz sawtooth + 111Hz square + 216Hz harmonic, 720Hz -> 420Hz LP, 650ms sustain + tail)
    const buzzFilter = ctx.createBiquadFilter();
    buzzFilter.type = "lowpass";
    buzzFilter.Q.setValueAtTime(1.2, impactTime);
    buzzFilter.frequency.setValueAtTime(720, impactTime);
    buzzFilter.frequency.exponentialRampToValueAtTime(420, impactTime + 0.65);

    const buzzGain = ctx.createGain();
    buzzGain.gain.setValueAtTime(0.0001, impactTime);
    buzzGain.gain.linearRampToValueAtTime(0.24, impactTime + 0.012);
    buzzGain.gain.setValueAtTime(0.22, impactTime + 0.48);
    buzzGain.gain.exponentialRampToValueAtTime(0.0001, impactTime + 0.65);

    const oscSaw = ctx.createOscillator();
    oscSaw.type = "sawtooth";
    oscSaw.frequency.setValueAtTime(108, impactTime);

    const oscSq = ctx.createOscillator();
    oscSq.type = "square";
    oscSq.frequency.setValueAtTime(111, impactTime);

    const oscHarm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    oscHarm.type = "triangle";
    oscHarm.frequency.setValueAtTime(216, impactTime);
    harmGain.gain.setValueAtTime(0.25, impactTime);

    oscSaw.connect(buzzFilter);
    oscSq.connect(buzzFilter);
    oscHarm.connect(harmGain);
    harmGain.connect(buzzFilter);

    buzzFilter.connect(buzzGain);
    buzzGain.connect(compressor);

    oscSaw.start(impactTime);
    oscSq.start(impactTime);
    oscHarm.start(impactTime);

    oscSaw.stop(impactTime + 0.67);
    oscSq.stop(impactTime + 0.67);
    oscHarm.stop(impactTime + 0.67);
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
  const { size, pad } = getMobileResponsiveStage();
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
    size,
  };
}

export function HammerBuzzerOverlay({ enabled }: HammerBuzzerOverlayProps) {
  const [activeBurst, setActiveBurst] = useState<ActiveBurst | null>(null);
  const nextIdRef = useRef(1);
  const timerRef = useRef<number | null>(null);

  const spawnBurst = useRef<
    (x: number, y: number, size: number, forced?: boolean) => void
  >(() => {});

  spawnBurst.current = (x: number, y: number, size: number, forced = false) => {
    const id = nextIdRef.current++;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    setActiveBurst({ id, x, y, size, forced });
    playHammerBuzzerSound();

    timerRef.current = window.setTimeout(() => {
      setActiveBurst((curr) => (curr?.id === id ? null : curr));
      timerRef.current = null;
    }, 2700);
  };

  useEffect(() => {
    const handleCustomTrigger = (e: Event) => {
      const detail = (
        e as CustomEvent<{ x?: number; y?: number; force?: boolean }>
      ).detail;
      const force = Boolean(detail?.force);
      if (!enabled && !force) return;

      const { size, pad } = getMobileResponsiveStage();
      const rawX = detail?.x ?? window.innerWidth / 2;
      const rawY = detail?.y ?? Math.min(220, window.innerHeight * 0.3);
      const x = Math.min(
        Math.max(pad, window.innerWidth - pad),
        Math.max(pad, rawX),
      );
      const y = Math.min(
        Math.max(pad, window.innerHeight - pad),
        Math.max(pad, rawY),
      );
      spawnBurst.current(x, y, size, force);
    };

    window.addEventListener("arthadesk:hammer-buzzer", handleCustomTrigger);
    return () => {
      window.removeEventListener("arthadesk:hammer-buzzer", handleCustomTrigger);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setActiveBurst((curr) => (curr?.forced ? curr : null));
      return;
    }

    const handleCaptureClick = (e: MouseEvent) => {
      const matched = isIconClickTarget(e.target);
      if (!matched) return;

      const { x, y, size } = clampToViewport(e.clientX, e.clientY, matched);
      spawnBurst.current(x, y, size, false);
    };

    document.addEventListener("click", handleCaptureClick, true);
    return () => {
      document.removeEventListener("click", handleCaptureClick, true);
    };
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  if (!activeBurst || (!enabled && !activeBurst.forced)) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
      aria-hidden="true"
    >
      <div
        key={activeBurst.id}
        className="hb-widget pointer-events-none fixed"
        style={{
          left: activeBurst.x,
          top: activeBurst.y,
          width: activeBurst.size,
          height: activeBurst.size,
        }}
      >
        <svg
          viewBox="0 0 230 230"
          className="h-full w-full overflow-visible drop-shadow-[0_14px_26px_rgba(0,0,0,0.55)]"
        >
          <defs>
            {/* Subtle Dark Radial Glow Backdrop */}
            <radialGradient id={`backdropGlow-${activeBurst.id}`} cx="50%" cy="54%" r="50%">
              <stop offset="0%" stopColor="#020617" stopOpacity="0.62" />
              <stop offset="55%" stopColor="#1E0505" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>

            {/* Active Bright-Red Radial Aura */}
            <radialGradient id={`activeAura-${activeBurst.id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF3B3B" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#EF4444" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
            </radialGradient>

            {/* Glossy 3D Crimson Dome Gradient (#FF2E2E to #8B0000) */}
            <radialGradient id={`domeGrad-${activeBurst.id}`} cx="38%" cy="28%" r="68%">
              <stop offset="0%" stopColor="#FF7A7A" />
              <stop offset="28%" stopColor="#FF2E2E" />
              <stop offset="68%" stopColor="#C81E1E" />
              <stop offset="100%" stopColor="#8B0000" />
            </radialGradient>

            {/* Dark Metallic Buzzer Housing Gradient */}
            <linearGradient id={`baseGrad-${activeBurst.id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="28%" stopColor="#334155" />
              <stop offset="52%" stopColor="#64748B" />
              <stop offset="78%" stopColor="#334155" />
              <stop offset="100%" stopColor="#090D16" />
            </linearGradient>

            {/* Metallic Top Rim Ring Gradient */}
            <linearGradient id={`rimGrad-${activeBurst.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="50%" stopColor="#475569" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            {/* Beveled Steel Hammer Head Gradient */}
            <linearGradient id={`steelHead-${activeBurst.id}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="35%" stopColor="#CBD5E1" />
              <stop offset="72%" stopColor="#64748B" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>

            {/* Gold Trim Collar/Band Gradient */}
            <linearGradient id={`goldTrim-${activeBurst.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="45%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>

            {/* Detailed Hardwood Handle Gradient */}
            <linearGradient id={`woodHandle-${activeBurst.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="40%" stopColor="#B45309" />
              <stop offset="100%" stopColor="#5C2806" />
            </linearGradient>
          </defs>

          {/* Subtle Dark Radial Backdrop */}
          <circle
            cx="115"
            cy="126"
            r="96"
            fill={`url(#backdropGlow-${activeBurst.id})`}
          />

          {/* Active Bright-Red Radial Aura When Pressed */}
          <ellipse
            cx="115"
            cy="140"
            rx="84"
            ry="44"
            fill={`url(#activeAura-${activeBurst.id})`}
            className="hb-aura"
          />

          {/* Pulsing Concentric Shockwave Rings */}
          <ellipse
            cx="115"
            cy="144"
            rx="62"
            ry="23"
            fill="none"
            stroke="#FF3B3B"
            strokeWidth="4"
            className="hb-ring-1"
          />
          <ellipse
            cx="115"
            cy="144"
            rx="72"
            ry="27"
            fill="none"
            stroke="#FCA5A5"
            strokeWidth="2.5"
            className="hb-ring-2"
          />

          {/* Corner Impact Sparks */}
          <g className="hb-spark-1">
            <path d="M84 118 L79 112 L86 115 L91 109 L88 117 L95 120 L87 121 L83 127 Z" fill="#FDE047" />
          </g>
          <g className="hb-spark-2">
            <path d="M146 118 L152 111 L149 118 L156 121 L148 122 L144 128 L143 121 L136 119 Z" fill="#FF3B3B" />
          </g>
          <g className="hb-spark-3">
            <circle cx="72" cy="144" r="4.2" fill="#FDBA74" />
            <circle cx="65" cy="149" r="2.2" fill="#FDE047" />
          </g>
          <g className="hb-spark-4">
            <circle cx="158" cy="144" r="4.2" fill="#FCA5A5" />
            <circle cx="165" cy="149" r="2.2" fill="#FDE047" />
          </g>

          {/* Ground Contact Shadow */}
          <ellipse
            cx="115"
            cy="184"
            rx="70"
            ry="19"
            fill="#020617"
            fillOpacity="0.65"
          />

          {/* Heavy Dark Metallic Buzzer Base Housing */}
          <path
            d="M49 156 L49 175 C49 185.5 78.5 194 115 194 C151.5 194 181 185.5 181 175 L181 156 Z"
            fill={`url(#baseGrad-${activeBurst.id})`}
            stroke="#475569"
            strokeWidth="1.5"
          />
          {/* Top Metallic Collar & Rim Highlights */}
          <ellipse
            cx="115"
            cy="156"
            rx="66"
            ry="18"
            fill={`url(#rimGrad-${activeBurst.id})`}
            stroke="#CBD5E1"
            strokeOpacity="0.55"
            strokeWidth="1.5"
          />
          <ellipse
            cx="115"
            cy="156"
            rx="54"
            ry="13"
            fill="#0F172A"
            stroke="#64748B"
            strokeWidth="1"
          />

          {/* 3D Red Dome Buzzer (compresses downward scaleY(0.68) translateY(8px)) */}
          <g className="hb-dome">
            <path
              d="M64 152 C64 106 86 88 115 88 C144 88 166 106 166 152 C166 161.5 143.2 167 115 167 C86.8 167 64 161.5 64 152 Z"
              fill={`url(#domeGrad-${activeBurst.id})`}
              stroke="#7F1D1D"
              strokeWidth="1.5"
            />
            {/* Top Specular Glass Reflection */}
            <ellipse
              cx="97"
              cy="108"
              rx="18"
              ry="8.5"
              transform="rotate(-22 97 108)"
              fill="#FFFFFF"
              fillOpacity="0.44"
            />
            <ellipse
              cx="126"
              cy="101"
              rx="6"
              ry="2.6"
              transform="rotate(14 126 101)"
              fill="#FFFFFF"
              fillOpacity="0.28"
            />
            {/* Active Bright Crimson Glow & Flash (#FF3B3B) */}
            <path
              d="M64 152 C64 106 86 88 115 88 C144 88 166 106 166 152 C166 161.5 143.2 167 115 167 C86.8 167 64 161.5 64 152 Z"
              fill="#FF3B3B"
              className="hb-flash"
            />
          </g>

          {/* Smash Motion-Arc Lines */}
          <g className="hb-motion-arc">
            <path
              d="M 88 18 A 88 88 0 0 1 142 84"
              fill="none"
              stroke="#FDE047"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M 76 28 A 76 76 0 0 1 126 88"
              fill="none"
              stroke="#FCA5A5"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>

          {/* Large Gavel / Sledge Hammer (cocks back -55deg, swings rapidly +16deg onto center dome) */}
          <g className="hb-hammer">
            {/* Hardwood Handle */}
            <rect
              x="28"
              y="75.5"
              width="80"
              height="13"
              rx="6.5"
              fill={`url(#woodHandle-${activeBurst.id})`}
              stroke="#451A03"
              strokeWidth="1.4"
            />
            {/* Handle Wood Grain Highlight */}
            <line
              x1="36"
              y1="79.5"
              x2="96"
              y2="79.5"
              stroke="#FDE68A"
              strokeOpacity="0.35"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* Brass Pommel End Cap */}
            <rect
              x="24"
              y="74"
              width="11"
              height="16"
              rx="4"
              fill={`url(#goldTrim-${activeBurst.id})`}
              stroke="#78350F"
              strokeWidth="1.2"
            />
            {/* Metallic Ferrule / Collar Connecting Handle to Head */}
            <rect
              x="92"
              y="73.5"
              width="12"
              height="17"
              rx="2.5"
              fill={`url(#goldTrim-${activeBurst.id})`}
              stroke="#78350F"
              strokeWidth="1.2"
            />

            {/* Heavy Beveled Steel / Gold Gavel Hammerhead */}
            <rect
              x="99"
              y="52"
              width="34"
              height="58"
              rx="7"
              fill={`url(#steelHead-${activeBurst.id})`}
              stroke="#1E293B"
              strokeWidth="1.8"
            />
            {/* Top Bevel Face */}
            <rect
              x="95"
              y="49"
              width="42"
              height="9"
              rx="4.5"
              fill={`url(#goldTrim-${activeBurst.id})`}
              stroke="#78350F"
              strokeWidth="1.3"
            />
            {/* Bottom Striking Face (Steel + Gold Band) */}
            <rect
              x="95"
              y="102"
              width="42"
              height="10"
              rx="4.5"
              fill={`url(#goldTrim-${activeBurst.id})`}
              stroke="#78350F"
              strokeWidth="1.3"
            />
            {/* Steel Face Edge Highlight */}
            <rect
              x="104"
              y="61"
              width="7"
              height="38"
              rx="3"
              fill="#FFFFFF"
              fillOpacity="0.35"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}
