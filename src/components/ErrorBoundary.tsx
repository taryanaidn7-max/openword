import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi gangguan tak terduga pada aplikasi.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-screen flex items-center justify-center bg-[#090d16] p-6 text-center">
          <div className="max-w-md w-full bg-[#0f172a] border border-red-500/40 rounded-2xl p-6 space-y-4 shadow-2xl">
            <AlertTriangle className="w-11 h-11 text-amber-400 mx-auto" />
            <h1 className="text-lg font-bold font-display text-white">
              Koneksi atau Sesi Terganggu
            </h1>
            <p className="text-xs text-slate-300 break-words max-h-36 overflow-y-auto bg-[#090d16] p-3 rounded-xl border border-white/10 text-left font-mono">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Muat Ulang Game</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
