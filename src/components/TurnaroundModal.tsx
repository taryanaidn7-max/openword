import React from 'react';
import { Download, X } from 'lucide-react';
import { downloadDataUrl } from '@/src/engine/characterApi';

interface TurnaroundModalProps {
  imageDataUrl: string;
  characterName: string;
  onClose: () => void;
}

export const TurnaroundModal: React.FC<TurnaroundModalProps> = ({
  imageDataUrl,
  characterName,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              3D Turnaround Sheet — {characterName}
            </h2>
            <p className="text-xs text-slate-500">Live 4-angle orthographic studio render captured from your 3D character</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                downloadDataUrl(
                  imageDataUrl,
                  `${characterName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_turnaround.png`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-4 bg-slate-50">
          <img
            src={imageDataUrl}
            alt="Character 4-Angle Turnaround"
            referrerPolicy="no-referrer"
            className="w-full rounded-xl border border-slate-200"
          />
        </div>
      </div>
    </div>
  );
};
