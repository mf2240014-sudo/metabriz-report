import { useEffect, useRef } from 'react';

interface Star {
  dist: number;
  angle: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
  thickness: number;
  hue: 'cyan' | 'sapphire' | 'white';
}

const STAR_PALETTE = [
  '255, 255, 255',
  '224, 242, 254',
  '186, 230, 253',
  '165, 243, 252',
  '191, 219, 254',
];

const LUNAR_MARIA = [
  { ox: -0.22, oy: -0.18, r: 0.24, alpha: 0.16 },
  { ox: 0.14, oy: -0.26, r: 0.18, alpha: 0.13 },
  { ox: 0.26, oy: 0.08, r: 0.22, alpha: 0.15 },
  { ox: -0.08, oy: 0.24, r: 0.19, alpha: 0.12 },
  { ox: 0.05, oy: -0.02, r: 0.14, alpha: 0.1 },
];

export default function StarryNightCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const stars: Star[] = [];
    const shootingStars: ShootingStar[] = [];

    // Offscreen buffer for crisp lunar phase crescent + crater masking
    const moonBuffer = document.createElement('canvas');
    const moonCtx = moonBuffer.getContext('2d');

    const getPivot = () => ({
      px: width * 0.5,
      py: height * 1.12,
    });

    const createStars = () => {
      stars.length = 0;
      const { px, py } = getPivot();
      const maxSpan = Math.hypot(Math.max(px, width - px), py) + 60;
      const area = width * height;
      const count = Math.min(440, Math.max(240, Math.round(area / 3800)));

      for (let i = 0; i < count; i++) {
        const isBright = Math.random() < 0.22;
        // Uniform area distribution across the rotating celestial disc
        const dist = Math.sqrt(Math.random()) * maxSpan;
        const angle = Math.random() * Math.PI * 2;
        stars.push({
          dist,
          angle,
          radius: isBright ? 1.3 + Math.random() * 1.3 : 0.6 + Math.random() * 0.95,
          baseAlpha: isBright ? 0.72 + Math.random() * 0.28 : 0.34 + Math.random() * 0.5,
          twinkleSpeed: 0.55 + Math.random() * 1.8,
          twinklePhase: Math.random() * Math.PI * 2,
          color: STAR_PALETTE[Math.floor(Math.random() * STAR_PALETTE.length)],
        });
      }
    };

    const spawnShootingStar = (initialProgress = 0) => {
      const dirChoice = Math.random();
      let startX: number;
      let startY: number;
      let angleRad: number;

      if (dirChoice < 0.45) {
        startX = Math.random() * width * 0.65;
        startY = Math.random() * height * 0.35;
        angleRad = (22 + Math.random() * 24) * (Math.PI / 180);
      } else if (dirChoice < 0.85) {
        startX = width * (0.35 + Math.random() * 0.65);
        startY = Math.random() * height * 0.35;
        angleRad = (134 + Math.random() * 24) * (Math.PI / 180);
      } else {
        const leftToRight = Math.random() > 0.5;
        startX = leftToRight ? -40 : width + 40;
        startY = height * (0.08 + Math.random() * 0.35);
        angleRad = leftToRight
          ? (15 + Math.random() * 20) * (Math.PI / 180)
          : (145 + Math.random() * 20) * (Math.PI / 180);
      }

      const speed = 740 + Math.random() * 520;
      const hueRoll = Math.random();
      const hue: ShootingStar['hue'] =
        hueRoll < 0.48 ? 'cyan' : hueRoll < 0.8 ? 'sapphire' : 'white';

      const maxLife = 0.85 + Math.random() * 0.65;
      const vx = Math.cos(angleRad) * speed;
      const vy = Math.sin(angleRad) * speed;

      shootingStars.push({
        x: startX + vx * initialProgress,
        y: startY + vy * initialProgress,
        vx,
        vy,
        length: 130 + Math.random() * 140,
        life: initialProgress,
        maxLife,
        thickness: 1.4 + Math.random() * 1.1,
        hue,
      });
    };

    const drawRealTimeMoon = () => {
      const nowDate = new Date();
      const secondsOfDay =
        nowDate.getHours() * 3600 +
        nowDate.getMinutes() * 60 +
        nowDate.getSeconds() +
        nowDate.getMilliseconds() / 1000;

      // Smooth east-to-west upper-sky arc driven directly by the real-time clock
      const shiftedHours = (secondsOfDay / 3600 + 6) % 24;
      const arcProgress = shiftedHours / 24; // 0 (east/left) -> 1 (west/right)

      const moonX = width * (0.14 + 0.72 * arcProgress);
      const moonY = height * (0.18 - 0.08 * Math.sin(Math.PI * arcProgress));
      const moonR = Math.max(48, Math.min(68, Math.round(Math.min(width, height) * 0.062)));

      // 1. Expansive luminous silver-blue ambient moonlight halo across the upper sky
      const ambientAura = ctx.createRadialGradient(
        moonX,
        moonY,
        moonR * 0.45,
        moonX,
        moonY,
        moonR * 8.5
      );
      ambientAura.addColorStop(0, 'rgba(241, 245, 249, 0.34)');
      ambientAura.addColorStop(0.16, 'rgba(224, 242, 254, 0.24)');
      ambientAura.addColorStop(0.4, 'rgba(147, 197, 253, 0.14)');
      ambientAura.addColorStop(0.7, 'rgba(56, 189, 248, 0.05)');
      ambientAura.addColorStop(1, 'rgba(15, 28, 56, 0)');
      ctx.fillStyle = ambientAura;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR * 8.5, 0, Math.PI * 2);
      ctx.fill();

      // 2. Bright silver-blue lunar corona
      const corona = ctx.createRadialGradient(
        moonX,
        moonY,
        moonR * 0.8,
        moonX,
        moonY,
        moonR * 2.8
      );
      corona.addColorStop(0, 'rgba(255, 255, 255, 0.56)');
      corona.addColorStop(0.42, 'rgba(224, 242, 254, 0.28)');
      corona.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR * 2.8, 0, Math.PI * 2);
      ctx.fill();

      // 3. Soft earthshine sphere so the entire round lunar disc reads clearly
      ctx.save();
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 58, 110, 0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();

      // 4. Crisp cratered luminous crescent rendered on offscreen moonBuffer
      if (moonCtx) {
        const bufSize = Math.ceil(moonR * 2.6 * dpr);
        if (moonBuffer.width !== bufSize || moonBuffer.height !== bufSize) {
          moonBuffer.width = bufSize;
          moonBuffer.height = bufSize;
        }

        moonCtx.setTransform(1, 0, 0, 1, 0, 0);
        moonCtx.clearRect(0, 0, bufSize, bufSize);
        moonCtx.scale(dpr, dpr);

        const localCenter = (bufSize / dpr) / 2;
        moonCtx.save();
        moonCtx.translate(localCenter, localCenter);
        moonCtx.rotate(-0.28); // gentle natural crescent tilt

        // Full illuminated silver-white lunar disc
        const discGrad = moonCtx.createRadialGradient(
          moonR * 0.25,
          -moonR * 0.2,
          moonR * 0.1,
          0,
          0,
          moonR
        );
        discGrad.addColorStop(0, '#ffffff');
        discGrad.addColorStop(0.55, '#f0f9ff');
        discGrad.addColorStop(1, '#bae6fd');

        moonCtx.beginPath();
        moonCtx.arc(0, 0, moonR, 0, Math.PI * 2);
        moonCtx.fillStyle = discGrad;
        moonCtx.fill();

        // Subtle lunar maria / surface texture clipped to disc
        moonCtx.save();
        moonCtx.clip();
        for (const mare of LUNAR_MARIA) {
          moonCtx.beginPath();
          moonCtx.arc(mare.ox * moonR, mare.oy * moonR, mare.r * moonR, 0, Math.PI * 2);
          moonCtx.fillStyle = `rgba(100, 116, 139, ${mare.alpha})`;
          moonCtx.fill();
        }
        moonCtx.restore();

        // Carve shadow side cleanly with destination-out to form wide luminous crescent
        moonCtx.globalCompositeOperation = 'destination-out';
        moonCtx.beginPath();
        moonCtx.arc(-moonR * 0.68, -moonR * 0.05, moonR * 0.94, 0, Math.PI * 2);
        moonCtx.fillStyle = 'rgba(0, 0, 0, 1)';
        moonCtx.fill();

        moonCtx.restore();
        moonCtx.globalCompositeOperation = 'source-over';

        const drawDim = bufSize / dpr;
        ctx.drawImage(
          moonBuffer,
          moonX - drawDim / 2,
          moonY - drawDim / 2,
          drawDim,
          drawDim
        );
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
    };

    resize();
    window.addEventListener('resize', resize);

    if (!prefersReducedMotion) {
      spawnShootingStar(0.15);
    }

    let rafId = 0;
    let lastTime = performance.now();
    let nextSpawnIn = 1.4;
    let skyRotation = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const t = now / 1000;

      if (!prefersReducedMotion) {
        // Gentle, continuous celestial sky rotation
        skyRotation += dt * 0.011;
      }

      // Deep midnight-sapphire sky gradient (#050811 to #0f1c38)
      const skyGrad = ctx.createLinearGradient(0, 0, width * 0.35, height);
      skyGrad.addColorStop(0, '#050811');
      skyGrad.addColorStop(0.52, '#091124');
      skyGrad.addColorStop(1, '#0f1c38');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle midnight-sapphire atmospheric depth
      const coreGlow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.24,
        20,
        width * 0.5,
        height * 0.24,
        Math.max(width, height) * 0.55
      );
      coreGlow.addColorStop(0, 'rgba(14, 116, 144, 0.14)');
      coreGlow.addColorStop(0.45, 'rgba(29, 78, 216, 0.08)');
      coreGlow.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      // Draw rotating starry sky around the celestial horizon pivot
      const { px, py } = getPivot();
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const rotatedAngle = s.angle + skyRotation;
        const sx = px + Math.cos(rotatedAngle) * s.dist;
        const sy = py + Math.sin(rotatedAngle) * s.dist;

        if (sx < -6 || sx > width + 6 || sy < -6 || sy > height + 6) continue;

        const wave = prefersReducedMotion
          ? 0.85
          : 0.55 + 0.45 * Math.sin(t * s.twinkleSpeed + s.twinklePhase);
        const alpha = Math.min(1, s.baseAlpha * wave);

        ctx.beginPath();
        ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${s.color}, ${alpha.toFixed(3)})`;
        ctx.fill();

        if (s.radius > 1.55 && alpha > 0.65) {
          ctx.strokeStyle = `rgba(${s.color}, ${(alpha * 0.32).toFixed(3)})`;
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(sx - s.radius * 2.4, sy);
          ctx.lineTo(sx + s.radius * 2.4, sy);
          ctx.moveTo(sx, sy - s.radius * 2.4);
          ctx.lineTo(sx, sy + s.radius * 2.4);
          ctx.stroke();
        }
      }

      // Draw real-time moving crescent Moon & soft silver-blue ambient moonlight glow
      drawRealTimeMoon();

      if (!prefersReducedMotion) {
        nextSpawnIn -= dt;
        if (nextSpawnIn <= 0) {
          spawnShootingStar();
          nextSpawnIn = 1.8 + Math.random() * 2.8;
        }

        // Occasional shooting stars streaking across the sky
        for (let i = shootingStars.length - 1; i >= 0; i--) {
          const m = shootingStars[i];
          m.life += dt;
          if (m.life >= m.maxLife) {
            shootingStars.splice(i, 1);
            continue;
          }

          m.x += m.vx * dt;
          m.y += m.vy * dt;

          const progress = m.life / m.maxLife;
          const fadeIn = Math.min(1, progress / 0.18);
          const fadeOut = Math.max(0, 1 - Math.pow(progress, 1.8));
          const alpha = fadeIn * fadeOut;

          const speed = Math.hypot(m.vx, m.vy);
          const dirX = m.vx / speed;
          const dirY = m.vy / speed;
          const tailX = m.x - dirX * m.length;
          const tailY = m.y - dirY * m.length;

          const rgb =
            m.hue === 'cyan'
              ? '103, 232, 249'
              : m.hue === 'sapphire'
              ? '147, 197, 253'
              : '248, 250, 252';

          const tailGrad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
          tailGrad.addColorStop(0, `rgba(255, 255, 255, ${(alpha * 0.95).toFixed(3)})`);
          tailGrad.addColorStop(0.22, `rgba(${rgb}, ${(alpha * 0.72).toFixed(3)})`);
          tailGrad.addColorStop(0.65, `rgba(${rgb}, ${(alpha * 0.22).toFixed(3)})`);
          tailGrad.addColorStop(1, `rgba(${rgb}, 0)`);

          ctx.strokeStyle = tailGrad;
          ctx.lineWidth = m.thickness;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          const coma = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.thickness * 4.5);
          coma.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
          coma.addColorStop(0.45, `rgba(${rgb}, ${(alpha * 0.55).toFixed(3)})`);
          coma.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = coma;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.thickness * 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    if (prefersReducedMotion) {
      drawFrame(performance.now());
    } else {
      rafId = window.requestAnimationFrame(drawFrame);
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none -z-10"
    />
  );
}
