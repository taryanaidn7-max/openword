import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

export interface AuthSnapshot {
  ready: boolean;
  user: User | null;
  signingIn: boolean;
  error: string | null;
}

type AuthListener = (snapshot: AuthSnapshot) => void;

class AuthManagerImpl {
  private snapshot: AuthSnapshot = {
    ready: false,
    user: null,
    signingIn: false,
    error: null,
  };
  private listeners = new Set<AuthListener>();
  private initialized = false;

  public init() {
    if (this.initialized) return;
    this.initialized = true;

    const readyFallbackTimer = window.setTimeout(() => {
      if (!this.snapshot.ready) {
        this.snapshot = {
          ...this.snapshot,
          ready: true,
          user: auth.currentUser ?? null,
          signingIn: false,
        };
        this.emit();
      }
    }, 3500);

    onAuthStateChanged(
      auth,
      (user) => {
        window.clearTimeout(readyFallbackTimer);
        this.snapshot = {
          ...this.snapshot,
          ready: true,
          user,
          signingIn: false,
        };
        this.emit();
      },
      () => {
        window.clearTimeout(readyFallbackTimer);
        this.snapshot = {
          ...this.snapshot,
          ready: true,
          user: auth.currentUser ?? null,
          signingIn: false,
        };
        this.emit();
      }
    );
  }

  public getSnapshot(): AuthSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: AuthListener): () => void {
    this.init();
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async loginWithGoogle(): Promise<User | null> {
    this.snapshot = { ...this.snapshot, signingIn: true, error: null };
    this.emit();
    try {
      const result = await signInWithPopup(auth, googleProvider);
      this.snapshot = {
        ready: true,
        user: result.user,
        signingIn: false,
        error: null,
      };
      this.emit();
      return result.user;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      this.snapshot = {
        ...this.snapshot,
        signingIn: false,
        error: msg,
      };
      this.emit();
      return null;
    }
  }

  public async logout(): Promise<void> {
    try {
      await signOut(auth);
      this.snapshot = {
        ready: true,
        user: null,
        signingIn: false,
        error: null,
      };
      this.emit();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal keluar dari akun.';
      this.snapshot = { ...this.snapshot, error: msg };
      this.emit();
    }
  }

  private emit() {
    this.listeners.forEach((cb) => cb(this.snapshot));
  }
}

export const authManager = new AuthManagerImpl();
