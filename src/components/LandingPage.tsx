import { motion, useReducedMotion } from 'motion/react';
import type { User } from 'firebase/auth';
import { ArrowRight, Link2, Upload } from 'lucide-react';
import type { AppRoute } from '../lib/router';
import AtmosphericBackground from './AtmosphericBackground';

interface LandingPageProps {
  user: User | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export default function LandingPage({
  user,
  onSignIn,
  onSignOut,
  onNavigate,
}: LandingPageProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.985 }}
      transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
      className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between text-slate-900"
    >
      <AtmosphericBackground variant="landing" />

      {/* Decorative Floating 3D Geometric Accents (desktop/tablet negative space, zero overlap on mobile) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] overflow-hidden">
        {/* Top-right floating isometric wireframe prism */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [-8, 10, -8], rotate: [0, 6, 0] }
          }
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="hidden lg:block absolute top-24 right-[8%] opacity-75"
        >
          <svg width="164" height="164" viewBox="0 0 164 164" fill="none">
            <defs>
              <linearGradient id="formaFacetA" x1="20" y1="16" x2="144" y2="148" gradientUnits="userSpaceOnUse">
                <stop stopColor="#8B5CF6" stopOpacity="0.28" />
                <stop offset="1" stopColor="#DDD6FE" stopOpacity="0.06" />
              </linearGradient>
            </defs>
            <polygon
              points="82,14 142,48 142,116 82,150 22,116 22,48"
              fill="url(#formaFacetA)"
              stroke="#7C3AED"
              strokeOpacity="0.32"
              strokeWidth="1.2"
            />
            <polyline
              points="22,48 82,82 142,48"
              stroke="#7C3AED"
              strokeOpacity="0.32"
              strokeWidth="1.1"
            />
            <line
              x1="82"
              y1="82"
              x2="82"
              y2="150"
              stroke="#7C3AED"
              strokeOpacity="0.32"
              strokeWidth="1.1"
            />
            <polygon
              points="82,36 122,58 122,104 82,126 42,104 42,58"
              stroke="#A78BFA"
              strokeOpacity="0.45"
              strokeDasharray="3 4"
              strokeWidth="1"
            />
          </svg>
        </motion.div>

        {/* Bottom-left floating orbital ring & octahedron */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [10, -10, 10], rotate: [0, -8, 0] }
          }
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="hidden md:block absolute bottom-20 left-[6%] opacity-65"
        >
          <svg width="128" height="128" viewBox="0 0 128 128" fill="none">
            <ellipse
              cx="64"
              cy="64"
              rx="52"
              ry="20"
              transform="rotate(-24 64 64)"
              stroke="#8B5CF6"
              strokeOpacity="0.3"
              strokeWidth="1.1"
            />
            <polygon
              points="64,22 94,64 64,106 34,64"
              fill="rgba(167, 139, 250, 0.1)"
              stroke="#6D28D9"
              strokeOpacity="0.28"
              strokeWidth="1.1"
            />
            <line
              x1="34"
              y1="64"
              x2="94"
              y2="64"
              stroke="#6D28D9"
              strokeOpacity="0.22"
              strokeWidth="1"
            />
          </svg>
        </motion.div>
      </div>

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="relative z-10 flex h-16 items-center justify-between gap-8 px-6 sm:px-10">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate({ name: 'home' })}
          className="font-display text-xl font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
        >
          FORMA
        </button>

        {/* Zone 2: Clean single-line text links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'upload' })}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cargar archivo
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'editor' })}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Editor 2.0
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'open' })}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Visualizar proyecto
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'viewer' })}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Visor 3D
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-4 py-2 text-xs font-medium text-slate-800 bg-white/90 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={user.email || 'Sesión iniciada'}
            >
              Cerrar sesión
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-950 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Iniciar sesión
            </button>
          )}
        </div>
      </header>

      {/* Main Editorial Hero Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-12 sm:px-10 sm:py-16">
        <div className="max-w-3xl">
          {/* Brand Mark */}
          <motion.div
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
            className="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-slate-800"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <polygon
                points="12,2 21,7 21,17 12,22 3,17 3,7"
                stroke="#6D28D9"
                strokeWidth="1.75"
                fill="rgba(139, 92, 246, 0.1)"
              />
              <polyline points="3,7 12,12 21,7" stroke="#6D28D9" strokeWidth="1.5" />
              <line x1="12" y1="12" x2="12" y2="22" stroke="#6D28D9" strokeWidth="1.5" />
            </svg>
            <span className="font-display tracking-wide">FORMA</span>
          </motion.div>

          {/* Main Display Headline */}
          <motion.h1
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="mt-6 font-display font-semibold tracking-tight text-slate-950 leading-[1.05]"
            style={{
              fontSize: 'clamp(2.5rem, 5.4vw, 4.4rem)',
              textWrap: 'balance',
            }}
          >
            Tus proyectos. En otra dimensión.
          </motion.h1>

          {/* Subtitle */}
          <motion.p
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.18, ease: EASE_OUT_EXPO }}
            className="mt-5 max-w-xl text-base sm:text-lg text-slate-600 leading-relaxed"
          >
            Visualizá, explorá y compartí modelos 3D desde cualquier lugar.
          </motion.p>
        </div>

        {/* Two Primary Options */}
        <div className="mt-12 sm:mt-14 grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {/* Option 1: Cargar mi archivo */}
          <motion.button
            type="button"
            layoutId="forma-action-upload"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.28, ease: EASE_OUT_EXPO }}
            whileHover={prefersReducedMotion ? undefined : { y: -3 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
            onClick={() => onNavigate({ name: 'upload' })}
            className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/85 p-7 sm:p-8 text-left shadow-[0_8px_30px_rgba(15,23,42,0.04)] hover:border-violet-300 hover:shadow-[0_14px_40px_rgba(109,40,217,0.08)] transition-all cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 border border-violet-200/70 text-violet-700 group-hover:bg-violet-600 group-hover:text-white group-hover:border-violet-600 transition-colors">
                  <Upload className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono-tabular text-slate-400">
                  GLB · GLTF · STL · OBJ
                </span>
              </div>

              <h2 className="mt-6 font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950">
                Cargar mi archivo
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Importá modelos 3D locales con materiales MTL y texturas asociadas para
                inspeccionarlos, ajustar su escala y guardarlos en tu espacio.
              </p>
            </div>

            <div className="mt-7 flex items-center gap-2 text-sm font-semibold text-violet-700 group-hover:text-violet-800">
              <span>Ir a cargar archivo</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </motion.button>

          {/* Option 2: Visualizar proyecto */}
          <motion.button
            type="button"
            layoutId="forma-action-open"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.38, ease: EASE_OUT_EXPO }}
            whileHover={prefersReducedMotion ? undefined : { y: -3 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.99 }}
            onClick={() => onNavigate({ name: 'open' })}
            className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/85 p-7 sm:p-8 text-left shadow-[0_8px_30px_rgba(15,23,42,0.04)] hover:border-slate-400 hover:shadow-[0_14px_40px_rgba(15,23,42,0.07)] transition-all cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 border border-slate-200/80 text-slate-800 group-hover:bg-slate-950 group-hover:text-white group-hover:border-slate-950 transition-colors">
                  <Link2 className="h-5 w-5" />
                </div>
                <span className="text-xs font-mono-tabular text-slate-400">
                  Enlace público
                </span>
              </div>

              <h2 className="mt-6 font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-950">
                Visualizar proyecto
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Pegá el enlace compartido de otro usuario para abrir el modelo 3D interactivo y
                consultar su documentación técnica sin necesidad de cuenta.
              </p>
            </div>

            <div className="mt-7 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span>Ingresar enlace</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </motion.button>
        </div>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-10 text-xs text-slate-500 border-t border-slate-200/60">
        <span>FORMA · Entorno de visualización espacial 3D</span>
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'editor' })}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Editor 2.0
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'viewer' })}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Abrir visor 3D
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'upload' })}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Cargar archivo
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ name: 'open' })}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            Abrir enlace
          </button>
        </div>
      </footer>
    </motion.div>
  );
}
