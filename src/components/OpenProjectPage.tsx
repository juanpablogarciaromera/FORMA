import { useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, ExternalLink, Link2 } from 'lucide-react';
import { getSafeErrorMessage } from '../lib/firebase';
import {
  buildPublicProjectPath,
  fetchPublicProjectByRoute,
  fetchPublishedProjectByShareId,
} from '../lib/projectStorage';
import { parseSharedProjectLink, type AppRoute } from '../lib/router';
import type { SavedProject } from '../types/model3d';
import AtmosphericBackground from './AtmosphericBackground';

interface OpenProjectPageProps {
  onNavigate: (route: AppRoute) => void;
  userPublicProjects: SavedProject[];
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export default function OpenProjectPage({
  onNavigate,
  userPublicProjects,
}: OpenProjectPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [linkInput, setLinkInput] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleOpenLink = async (rawValue: string) => {
    setErrorMessage(null);
    const parsed = parseSharedProjectLink(rawValue);
    if (!parsed.ok) {
      setErrorMessage(parsed.error);
      return;
    }

    setIsValidating(true);
    try {
      if (parsed.kind === 'share') {
        await fetchPublishedProjectByShareId(parsed.shareId);
        onNavigate({
          name: 'public-share',
          shareId: parsed.shareId,
        });
      } else {
        await fetchPublicProjectByRoute(parsed.username, parsed.projectId);
        onNavigate({
          name: 'public-project',
          username: parsed.username,
          projectId: parsed.projectId,
        });
      }
    } catch (err) {
      setErrorMessage(
        getSafeErrorMessage(err, 'No se pudo abrir el proyecto compartido.'),
      );
    } finally {
      setIsValidating(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleOpenLink(linkInput);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -10 }}
      transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
      className="relative min-h-screen w-full flex flex-col text-slate-900"
    >
      <AtmosphericBackground variant="subpage" />

      {/* Top Navigation */}
      <header className="relative z-10 flex h-16 items-center justify-between gap-6 px-6 sm:px-10">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al inicio
          </button>
          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onNavigate({ name: 'home' })}
            className="font-display text-lg font-bold tracking-tight text-slate-950 cursor-pointer"
          >
            FORMA
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNavigate({ name: 'upload' })}
          className="text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cargar mi archivo
        </button>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-12">
        <motion.section
          layoutId="forma-action-open"
          className="rounded-2xl border border-slate-200/90 bg-white/95 p-7 sm:p-9 shadow-[0_12px_40px_rgba(15,23,42,0.05)]"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 border border-violet-200/70 text-violet-700">
            <Link2 className="h-5 w-5" />
          </div>

          <h1 className="mt-5 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950">
            Explorá un proyecto.
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            Pegá el enlace que te compartieron para visualizar el modelo 3D.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="shared-link-input" className="sr-only">
                Enlace compartido del proyecto
              </label>
              <input
                id="shared-link-input"
                type="text"
                value={linkInput}
                onChange={(e) => {
                  setLinkInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={`${window.location.origin}/p/fm_...`}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isValidating}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-slate-950 rounded-xl hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>{isValidating ? 'Verificando proyecto...' : 'Visualizar proyecto'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Real user-owned public projects (if signed in & existing in Firestore) */}
          {userPublicProjects.length > 0 && (
            <div className="mt-7 border-t border-slate-200 pt-5">
              <div className="text-xs font-semibold text-slate-700">
                Tus proyectos públicos recientes
              </div>
              <div className="mt-2.5 space-y-2">
                {userPublicProjects.slice(0, 3).map((proj) => {
                  const path = buildPublicProjectPath(proj);
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() =>
                        proj.shareId
                          ? onNavigate({
                              name: 'public-share',
                              shareId: proj.shareId,
                            })
                          : onNavigate({
                              name: 'public-project',
                              username: proj.shareUsername,
                              projectId: proj.id,
                            })
                      }
                      className="w-full flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left hover:border-violet-300 hover:bg-white transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {proj.name}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                          {path}
                        </div>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </motion.section>
      </main>
    </motion.div>
  );
}
