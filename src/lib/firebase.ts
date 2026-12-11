import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

function extractErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '').toLowerCase();
  }
  return '';
}

function unwrapRawErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Not JSON
    }
  }
  return trimmed;
}

export function getSafeErrorMessage(
  error: unknown,
  fallbackMessage = 'Ocurrió un error al procesar la solicitud. Intentá nuevamente.',
): string {
  const code = extractErrorCode(error);
  const rawMessage = unwrapRawErrorMessage(error);
  const lower = rawMessage.toLowerCase();

  if (
    code.includes('permission-denied') ||
    code.includes('storage/unauthorized') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return 'No tenés permisos suficientes para realizar esta operación o el recurso es privado.';
  }

  if (code.includes('unauthenticated') || code.includes('storage/unauthenticated')) {
    return 'Tu sesión expiró o no está iniciada. Iniciá sesión con Google e intentá nuevamente.';
  }

  if (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('network-request-failed') ||
    lower.includes('client is offline') ||
    lower.includes('network error') ||
    lower.includes('failed to fetch')
  ) {
    return 'No se pudo conectar con el servidor. Verificá tu conexión a internet e intentá de nuevo.';
  }

  if (code.includes('not-found') || code.includes('storage/object-not-found')) {
    return 'No se encontró el recurso solicitado.';
  }

  if (code.includes('storage/bucket-not-found') || code.includes('storage/project-not-found')) {
    return 'El almacenamiento de archivos no está disponible en este momento.';
  }

  if (code.includes('resource-exhausted') || code.includes('storage/quota-exceeded')) {
    return 'Se alcanzó el límite temporal de almacenamiento o operaciones. Intentá nuevamente más tarde.';
  }

  if (code.includes('storage/canceled')) {
    return 'La subida del archivo fue cancelada.';
  }

  if (code.includes('auth/popup-closed-by-user')) {
    return 'Se cerró la ventana de inicio de sesión antes de completar el acceso.';
  }

  if (!rawMessage) {
    return fallbackMessage;
  }

  // Never expose raw Firebase/JSON/stack/email/UID internals to users
  if (
    rawMessage.startsWith('{') ||
    rawMessage.includes('FirebaseError:') ||
    rawMessage.includes('authInfo') ||
    rawMessage.includes('providerInfo') ||
    rawMessage.includes('providerData') ||
    /\busers\/[A-Za-z0-9_-]{12,}\//.test(rawMessage) ||
    /\buid\s*[:=]\s*[A-Za-z0-9_-]+/i.test(rawMessage) ||
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(rawMessage)
  ) {
    return fallbackMessage;
  }

  return rawMessage;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const safeMessage = getSafeErrorMessage(
    error,
    'Error de sincronización con la base de datos.',
  );
  const errInfo: FirestoreErrorInfo = {
    error: safeMessage,
    operationType,
    path,
  };
  console.error(`Firestore Error (${operationType}${path ? ` · ${path}` : ''}):`, safeMessage);
  throw new Error(errInfo.error);
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Por favor revisa tu configuración de Firebase (cliente sin conexión).');
      return false;
    }
    // Permission denied or not-found from server confirms connectivity
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

void testConnection();
