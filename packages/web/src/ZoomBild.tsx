import { Box } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';

interface Props {
  src: string;
  alt?: string;
  /** `rahmen`: zoom only inside its own frame, pinch only (page scroll stays); `vollbild`: fills the parent, wheel/double tap/pan. */
  modus: 'rahmen' | 'vollbild';
  /** Plain tap (not right after a pinch or pan). */
  onTap?: () => void;
  /** Reports whether the image is currently zoomed in (scale > 1). */
  onGezoomt?: (gezoomt: boolean) => void;
}

/** Image with pinch/wheel/double-tap zoom and pan, clipped to its frame (`react-zoom-pan-pinch`). */
export function ZoomBild({ src, alt = '', modus, onTap, onGezoomt }: Props) {
  const [gezoomt, setGezoomt] = useState(false);
  const letzteGeste = useRef(0);
  const zuletzt = useRef(false);
  const melden = useRef(onGezoomt);
  const voll = modus === 'vollbild';

  useEffect(() => {
    melden.current = onGezoomt;
  });
  useEffect(() => () => melden.current?.(false), []);

  const aktiv = useRef(new Set<number>());
  const tippStart = useRef<{ x: number; y: number; zeit: number } | null>(null);
  const stand = useRef({ scale: 1, x: 0, y: 0 });

  return (
    <Box
      // The lib calls preventDefault on touchstart/mousedown, so the browser sends no `click`:
      // detect the tap via pointer events (capture, the lib stops propagation).
      onPointerDownCapture={(e) => {
        aktiv.current.add(e.pointerId);
        tippStart.current =
          aktiv.current.size === 1 ? { x: e.clientX, y: e.clientY, zeit: Date.now() } : null;
      }}
      onPointerUpCapture={(e) => {
        const t = tippStart.current;
        aktiv.current.delete(e.pointerId);
        tippStart.current = null;
        if (!t || aktiv.current.size > 0 || !onTap) return;
        const nah = Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10;
        if (nah && Date.now() - t.zeit < 500 && letzteGeste.current < t.zeit) onTap();
      }}
      onPointerCancelCapture={(e) => {
        aktiv.current.delete(e.pointerId);
        tippStart.current = null;
      }}
      style={{
        overflow: 'hidden',
        borderRadius: voll ? 0 : 'var(--mantine-radius-sm)',
        ...(voll ? { width: '100%', height: '100%' } : {}),
        // At scale 1 the finger scrolls the page; zoomed it pans the image.
        touchAction: voll || gezoomt ? 'none' : 'pan-y',
      }}
    >
      <TransformWrapper
        initialScale={1}
        minScale={1}
        maxScale={voll ? 6 : 4}
        centerOnInit
        panning={{ disabled: !voll && !gezoomt }}
        wheel={{ disabled: !voll }}
        doubleClick={{ disabled: !voll, mode: 'toggle', step: 1.5 }}
        pinch={{ disabled: false }}
        onTransform={(_ref, s) => {
          const z = s.scale > 1.01;
          if (z !== zuletzt.current) {
            zuletzt.current = z;
            setGezoomt(z);
            melden.current?.(z);
          }
          // Only a real change counts as gesture (the lib also reports on init/mousedown).
          const v = stand.current;
          if (
            Math.abs(s.scale - v.scale) > 0.01 ||
            Math.abs(s.positionX - v.x) > 3 ||
            Math.abs(s.positionY - v.y) > 3
          ) {
            letzteGeste.current = Date.now();
          }
          stand.current = { scale: s.scale, x: s.positionX, y: s.positionY };
        }}
      >
        <TransformComponent
          wrapperStyle={{ width: '100%', height: voll ? '100%' : 'auto', touchAction: 'inherit' }}
          contentStyle={{ width: '100%', height: voll ? '100%' : 'auto' }}
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            style={{
              display: 'block',
              width: '100%',
              height: voll ? '100%' : 'auto',
              objectFit: 'contain',
              cursor: onTap && !gezoomt ? 'zoom-in' : undefined,
              userSelect: 'none',
            }}
          />
        </TransformComponent>
      </TransformWrapper>
    </Box>
  );
}
