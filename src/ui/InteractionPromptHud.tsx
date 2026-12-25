import React, { useEffect, useState } from 'react';
import {
  Armchair,
  DoorClosed,
  DoorOpen,
  Info,
  Lightbulb,
  Store,
  ArrowUpFromLine,
  Music,
  Bell,
} from 'lucide-react';
import type {
  InteractableKind,
  InteractionFeedbackToast,
  InteractionFocusSnapshot,
} from '../interaction/interactionTypes';

interface InteractionPromptHudProps {
  focus: InteractionFocusSnapshot | null;
  feedback: InteractionFeedbackToast | null;
  touchControlsActive?: boolean;
  onTrigger: () => void;
}

function renderKindIcon(kind: InteractableKind, isOpen: boolean) {
  const cls = 'h-4 w-4 text-[#C8A97E] shrink-0';
  switch (kind) {
    case 'gate':
    case 'door':
    case 'shutter':
    case 'window':
      return isOpen ? <DoorOpen className={cls} aria-hidden="true" /> : <DoorClosed className={cls} aria-hidden="true" />;
    case 'bench':
      return <Armchair className={cls} aria-hidden="true" />;
    case 'stall':
      return <Store className={cls} aria-hidden="true" />;
    case 'switch':
      return <Lightbulb className={cls} aria-hidden="true" />;
    case 'stair':
      return <ArrowUpFromLine className={cls} aria-hidden="true" />;
    case 'organ':
      return <Music className={cls} aria-hidden="true" />;
    case 'bell':
      return <Bell className={cls} aria-hidden="true" />;
    case 'plaque':
    default:
      return <Info className={cls} aria-hidden="true" />;
  }
}

export const InteractionPromptHud: React.FC<InteractionPromptHudProps> = ({
  focus,
  feedback,
  touchControlsActive = false,
  onTrigger,
}) => {
  const [visibleToast, setVisibleToast] = useState<InteractionFeedbackToast | null>(null);

  useEffect(() => {
    if (!feedback) return;
    setVisibleToast(feedback);
    const timer = window.setTimeout(() => {
      setVisibleToast((curr) => (curr?.id === feedback.id ? null : curr));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  if (!focus && !visibleToast) {
    return null;
  }

  const bottomOffset = touchControlsActive ? 'bottom-36 sm:bottom-24' : 'bottom-8';

  return (
    <div
      className={`pointer-events-none fixed left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2 ${bottomOffset}`}
    >
      {visibleToast && (
        <div
          className="rounded border border-[#C8A97E]/35 px-3 py-1.5 text-xs font-medium tracking-wide text-[#F5EFE2] shadow-lg"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.90)' }}
          role="status"
          aria-live="polite"
        >
          {visibleToast.message}
        </div>
      )}

      {focus && (
        <button
          type="button"
          onClick={onTrigger}
          className="pointer-events-auto flex cursor-pointer items-center gap-2.5 rounded-md border border-[#C8A97E]/65 px-3.5 py-2 text-left text-[#E8DFD1] shadow-xl transition-colors hover:border-[#E5A93C] hover:bg-[#23262B]"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.92)' }}
          aria-label={`${focus.promptAction}: ${focus.label}`}
        >
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-[#C8A97E]/60 bg-[#23262B] px-1.5 font-mono text-[11px] font-semibold text-[#E5A93C]">
            E
          </span>
          {renderKindIcon(focus.kind, focus.isOpen)}
          <div className="flex flex-col leading-tight">
            <span className="text-xs font-semibold text-[#F5EFE2]">
              {focus.promptAction}
            </span>
            <span className="text-[11px] text-[#C8A97E]/90">
              {focus.label}
              {(focus.kind === 'gate' ||
                focus.kind === 'door' ||
                focus.kind === 'shutter' ||
                focus.kind === 'window') && (
                <span className="ml-1.5 text-[#9A948A]">
                  · {focus.isOpen ? 'Open' : 'Closed'}
                </span>
              )}
              {focus.kind === 'switch' && (
                <span className="ml-1.5 text-[#9A948A]">
                  · {focus.isActive ? 'On' : 'Off'}
                </span>
              )}
            </span>
          </div>
        </button>
      )}
    </div>
  );
};
