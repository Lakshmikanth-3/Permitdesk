"use client";
import { useRef, useState } from "react";
export function Signature({
  onChange,
}: {
  onChange: (value: string | undefined) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * event.currentTarget.width) / box.width,
      y: ((event.clientY - box.top) * event.currentTarget.height) / box.height,
    };
  }
  return (
    <div className="signature-field">
      <div className="signature-heading">
        <span>
          Signature <small>Optional</small>
        </span>
        <button
          type="button"
          onClick={() => {
            const c = canvas.current;
            c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
            setHasInk(false);
            onChange(undefined);
          }}
        >
          Clear
        </button>
      </div>
      <div className="signature-pad">
        {!hasInk && <span>Draw your signature</span>}
        <canvas
          ref={canvas}
          width={600}
          height={180}
          aria-label="Draw approval signature"
          onPointerDown={(event) => {
            event.preventDefault();
            drawing.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            const p = position(event);
            const ctx = event.currentTarget.getContext("2d")!;
            ctx.strokeStyle = "#133e33";
            ctx.lineWidth = 2.5;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + 0.1, p.y + 0.1);
            ctx.stroke();
            setHasInk(true);
          }}
          onPointerMove={(event) => {
            if (!drawing.current) return;
            const p = position(event);
            const ctx = event.currentTarget.getContext("2d")!;
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }}
          onPointerUp={(event) => {
            if (!drawing.current) return;
            drawing.current = false;
            onChange(event.currentTarget.toDataURL("image/png"));
          }}
          onPointerCancel={(event) => {
            drawing.current = false;
            onChange(event.currentTarget.toDataURL("image/png"));
          }}
        />
      </div>
    </div>
  );
}
