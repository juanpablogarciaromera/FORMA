import { motion, useReducedMotion } from 'motion/react';

interface AtmosphericBackgroundProps {
  variant?: 'landing' | 'subpage';
}

/**
 * FORMA atmospheric backdrop:
 * - Warm white base (#FDFCFB)
 * - Soft progressive violet & lavender radial washes fading into warm white
 * - Multi-density dot-matrix layers with radial masks that fade out gracefully
 * - Subtle ambient drift (disabled automatically under prefers-reduced-motion)
 */
export default function AtmosphericBackground({
  variant = 'landing',
}: AtmosphericBackgroundProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#FDFCFB]"
    >
      {/* Primary soft violet & lavender radial washes transitioning to warm white */}
      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, 18, -10, 0],
                y: [0, -14, 10, 0],
                scale: [1, 1.04, 0.98, 1],
              }
        }
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -top-44 left-[12%] h-[580px] w-[760px] rounded-full opacity-90"
        style={{
          background:
            'radial-gradient(circle at 45% 45%, rgba(139, 92, 246, 0.16) 0%, rgba(196, 181, 253, 0.14) 38%, rgba(253, 252, 251, 0) 74%)',
        }}
      />

      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, -22, 12, 0],
                y: [0, 16, -12, 0],
                scale: [1, 0.97, 1.03, 1],
              }
        }
        transition={{
          duration: 22,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -bottom-52 right-[4%] h-[620px] w-[780px] rounded-full opacity-85"
        style={{
          background:
            'radial-gradient(circle at 55% 55%, rgba(167, 139, 250, 0.14) 0%, rgba(221, 214, 254, 0.13) 42%, rgba(253, 252, 251, 0) 75%)',
        }}
      />

      {variant === 'landing' && (
        <div
          className="absolute top-[28%] left-1/2 h-[480px] w-[900px] -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(237, 233, 254, 0.36) 0%, rgba(253, 252, 251, 0) 70%)',
          }}
        />
      )}

      {/* Dot-matrix layer 1: crisp fine dots masked progressively across top-right & lower-left */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(rgba(109, 40, 217, 0.24) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
          maskImage:
            'radial-gradient(ellipse 68% 58% at 78% 24%, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.35) 52%, transparent 82%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 68% 58% at 78% 24%, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.35) 52%, transparent 82%)',
        }}
      />

      {/* Dot-matrix layer 2: softer wider matrix fading from bottom-left */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(rgba(124, 58, 237, 0.16) 1.1px, transparent 1.1px)',
          backgroundSize: '30px 30px',
          maskImage:
            'radial-gradient(ellipse 64% 55% at 18% 78%, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.28) 54%, transparent 85%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 64% 55% at 18% 78%, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.28) 54%, transparent 85%)',
        }}
      />

      {/* Subtle architectural hairline texture */}
      <div
        className="absolute inset-0 opacity-[0.26]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px)',
          backgroundSize: '96px 96px',
          maskImage:
            'radial-gradient(ellipse 85% 75% at 50% 48%, rgba(0,0,0,0.6) 0%, transparent 80%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 75% at 50% 48%, rgba(0,0,0,0.6) 0%, transparent 80%)',
        }}
      />
    </div>
  );
}
