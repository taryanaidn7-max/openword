import React from 'react';
import { ChevronDown, ChevronUp, Play } from 'lucide-react';
import { ANIMATION_LIST } from '@/src/assets/characters/catalog';
import { CatalogTab } from '@/src/components/LeftCatalogPanel';
import { AnimationId } from '@/src/types/character';

interface BottomStudioDockProps {
  activeTab: CatalogTab;
  onSelectTab: (tab: CatalogTab) => void;
  activeAnimation: AnimationId;
  onSelectAnimation: (anim: AnimationId) => void;
  showAnimationStrip: boolean;
  onToggleAnimationStrip: () => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
}

const BOTTOM_TABS: { id: CatalogTab | 'animation_strip'; label: string }[] = [
  { id: 'base', label: 'Character' },
  { id: 'face', label: 'Face' },
  { id: 'hair', label: 'Hair' },
  { id: 'headwear', label: 'Topi / Hat' },
  { id: 'top', label: 'Clothing' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'animation_strip', label: 'Animation' },
  { id: 'presets', label: 'Presets' },
];

export const BottomStudioDock: React.FC<BottomStudioDockProps> = ({
  activeTab,
  onSelectTab,
  activeAnimation,
  onSelectAnimation,
  showAnimationStrip,
  onToggleAnimationStrip,
  zenMode,
  onToggleZenMode,
}) => {
  return (
    <div className="bg-white border-t border-slate-200 px-4 py-2 flex flex-col gap-2 shrink-0">
      {/* Animation Strip (when Animation tab or strip is expanded) */}
      {showAnimationStrip && !zenMode && (
        <div className="flex items-center gap-1.5 overflow-x-auto studio-scroll pb-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1 shrink-0">
            <Play className="w-3 h-3 text-blue-600" />
            Action
          </span>
          {ANIMATION_LIST.map((anim) => (
            <button
              key={anim.id}
              onClick={() => onSelectAnimation(anim.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeAnimation === anim.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {anim.label}
            </button>
          ))}
        </div>
      )}

      {/* Primary Bottom Navigation Row */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 overflow-x-auto studio-scroll">
          {BOTTOM_TABS.map((t) => {
            const isAnim = t.id === 'animation_strip';
            const active = isAnim
              ? showAnimationStrip
              : activeTab === t.id || (t.id === 'top' && (activeTab === 'bottom' || activeTab === 'footwear'));
            return (
              <button
                key={t.id}
                onClick={() => {
                  if (isAnim) onToggleAnimationStrip();
                  else onSelectTab(t.id as CatalogTab);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={onToggleZenMode}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {zenMode ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {zenMode ? 'Show Panels' : 'Clean View'}
        </button>
      </div>
    </div>
  );
};
