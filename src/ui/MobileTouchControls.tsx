import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Footprints, Minus, Plus } from 'lucide-react';
import { computeVirtualJoystickVector } from '../player/touchControlsMath';

interface MobileTouchControlsProps {
  cameraMode: 'tour' | 'thirdPerson' | 'overhead';
  onMoveInput: (forward: number, strafe: number) => void;
  onSprintChange: (active: boolean) => void;
  onZoomStep: (deltaY: number) => void;
}

const PAD_RADIUS_PX = 56;
const MAX_KNOB_OFFSET_PX = 42;

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  cameraMode,
  onMoveInput,
  onSprintChange,
  onZoomStep,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [padActive, setPadActive] = useState(false);
  const [sprintActive, setSprintActive] = useState(false);

  const resetStick = useCallback(() => {
    activePointerIdRef.current = null;
    setPadActive(false);
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    onMoveInput(0, 0);
  }, [onMoveInput]);

  useEffect(() => {
    const onBlur = () => {
      resetStick();
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      onMoveInput(0, 0);
      onSprintChange(false);
    };
  }, [onMoveInput, onSprintChange, resetStick]);

  const updateStickFromClientPos = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - centerRef.current.x;
      const dy = clientY - centerRef.current.y;
      const vec = computeVirtualJoystickVector(dx, dy, MAX_KNOB_OFFSET_PX, 0.14);
      if (knobRef.current) {
        knobRef.current.style.transform = `translate3d(${vec.knobX.toFixed(1)}px, ${vec.knobY.toFixed(1)}px, 0px)`;
      }
      onMoveInput(vec.forward, vec.strafe);
    },
    [onMoveInput],
  );

  const handlePadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerIdRef.current !== null) return;
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;

    centerRef.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    activePointerIdRef.current = e.pointerId;
    setPadActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure in synthetic pointer environments
    }
    updateStickFromClientPos(e.clientX, e.clientY);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerIdRef.current !== e.pointerId) return;
    updateStickFromClientPos(e.clientX, e.clientY);
  };

  const handlePadPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failure
    }
    resetStick();
  };

  const handleToggleSprint = (e: React.PointerEvent | React.MouseEvent) => {
    e.stopPropagation();
  };

  const toggleSprintClick = () => {
    const next = !sprintActive;
    setSprintActive(next);
    onSprintChange(next);
  };

  return (
    <div
      data-testid="mobile-touch-controls"
      className="pointer-events-none fixed inset-0 z-20 flex items-end justify-between p-4 pb-5 select-none sm:p-6"
    >
      {/* Left-Thumb Virtual Movement Joystick */}
      <div className="pointer-events-auto flex flex-col items-center gap-1.5">
        <div
          ref={padRef}
          data-testid="mobile-joystick"
          role="application"
          aria-label={
            cameraMode === 'overhead'
              ? 'Virtual map pan joystick'
              : 'Virtual movement joystick'
          }
          onPointerDown={handlePadPointerDown}
          onPointerMove={handlePadPointerMove}
          onPointerUp={handlePadPointerUpOrCancel}
          onPointerCancel={handlePadPointerUpOrCancel}
          onContextMenu={(e) => e.preventDefault()}
          className={`relative flex items-center justify-center rounded-full border transition-colors ${
            padActive
              ? 'border-[#D97724] shadow-[0_0_18px_rgba(217,119,36,0.28)]'
              : 'border-[#C8A97E]/45'
          }`}
          style={{
            width: `${PAD_RADIUS_PX * 2}px`,
            height: `${PAD_RADIUS_PX * 2}px`,
            backgroundColor: 'rgba(20, 21, 23, 0.68)',
            touchAction: 'none',
          }}
        >
          {/* Subtle Inner Crosshair Ring & Cardinal Ticks */}
          <div className="pointer-events-none absolute inset-4 rounded-full border border-[#C8A97E]/20" />
          <div className="pointer-events-none absolute top-2 left-1/2 h-1.5 w-0.5 -translate-x-1/2 bg-[#C8A97E]/55" />
          <div className="pointer-events-none absolute bottom-2 left-1/2 h-1.5 w-0.5 -translate-x-1/2 bg-[#C8A97E]/35" />
          <div className="pointer-events-none absolute top-1/2 left-2 h-0.5 w-1.5 -translate-y-1/2 bg-[#C8A97E]/35" />
          <div className="pointer-events-none absolute top-1/2 right-2 h-0.5 w-1.5 -translate-y-1/2 bg-[#C8A97E]/35" />

          {/* Draggable Brass Thumb Knob */}
          <div
            ref={knobRef}
            data-testid="mobile-joystick-knob"
            className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#E5A93C] shadow-lg"
            style={{
              backgroundColor: padActive
                ? 'rgba(217, 119, 36, 0.92)'
                : 'rgba(200, 169, 126, 0.34)',
              transform: 'translate3d(0px, 0px, 0px)',
              willChange: 'transform',
            }}
          >
            <div className="h-3.5 w-3.5 rounded-full bg-[#E8DFD1]/85" />
          </div>
        </div>
        <span
          className="rounded px-2 py-0.5 text-[11px] font-medium text-[#E8DFD1]/80"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.68)' }}
        >
          {cameraMode === 'overhead' ? 'Pan' : 'Move'}
        </span>
      </div>

      {/* Right-Thumb Sprint + Zoom Controls (Drag open screen to rotate camera) */}
      <div
        className="pointer-events-auto flex flex-col items-end gap-2.5"
        onPointerDown={handleToggleSprint}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onZoomStep(-160);
            }}
            aria-label="Zoom camera in"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#C8A97E]/40 text-[#E8DFD1] transition-colors active:scale-95 active:border-[#D97724]"
            style={{ backgroundColor: 'rgba(20, 21, 23, 0.78)', touchAction: 'manipulation' }}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onZoomStep(160);
            }}
            aria-label="Zoom camera out"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#C8A97E]/40 text-[#E8DFD1] transition-colors active:scale-95 active:border-[#D97724]"
            style={{ backgroundColor: 'rgba(20, 21, 23, 0.78)', touchAction: 'manipulation' }}
          >
            <Minus className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {cameraMode !== 'overhead' && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              toggleSprintClick();
            }}
            aria-label="Toggle sprint speed"
            aria-pressed={sprintActive}
            data-testid="mobile-sprint-button"
            className={`flex h-14 min-w-[84px] cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors active:scale-95 ${
              sprintActive
                ? 'border-[#E5A93C] bg-[#D97724] text-[#141517]'
                : 'border-[#C8A97E]/45 text-[#E8DFD1]'
            }`}
            style={
              sprintActive
                ? { touchAction: 'manipulation' }
                : { backgroundColor: 'rgba(20, 21, 23, 0.78)', touchAction: 'manipulation' }
            }
          >
            <Footprints className="h-4 w-4" aria-hidden="true" />
            <span>{sprintActive ? 'Sprinting' : 'Sprint'}</span>
          </button>
        )}

        <span
          className="rounded px-2 py-0.5 text-[11px] font-medium text-[#E8DFD1]/75"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.68)' }}
        >
          Drag screen to look
        </span>
      </div>
    </div>
  );
};
