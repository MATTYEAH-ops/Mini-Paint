// --- src/components/Canvas.tsx ---
import React, { useEffect, useRef, useState } from "react";

// Paint con: pincel, Goma (eraser), Undo, Limpiar, Guardar PNG,
// + Cargar imagen (input/drag&drop), mover con arrastre y escalar con la rueda
export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef({ x: 0, y: 0 });
  const historyRef = useRef<ImageData[]>([]);

  const [color, setColor] = useState("#111827");
  const [size, setSize] = useState(6);
  const [isEraser, setIsEraser] = useState(false);

  // --- Estado de colocado de imagen ---
  type Placing = { img: HTMLImageElement; url: string; x: number; y: number; w: number; h: number };
  const [placing, setPlacing] = useState<Placing | null>(null);
  const draggingImgRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const snapshotURLRef = useRef<string | null>(null); // base antes de colocar imagen
  const snapshotImgRef = useRef<HTMLImageElement | null>(null);

  // Ajusta el canvas al contenedor (80vw x 80vh) con soporte DPR
  useEffect(() => {
    const canvas = canvasRef.current!;
    const container = containerRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctxRef.current = ctx;
    const dpr = Math.max(1, window.devicePixelRatio || 1);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const prev = canvas.toDataURL("image/png");

      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);

      // fondo blanco
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, rect.width, rect.height);

      // restaurar contenido previo escalado
      if (prev && prev !== "data:,") {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, rect.width, rect.height);
          // si estamos colocando imagen, re-dibuja overlay
          if (placing) redrawPlacing(placing);
        };
        img.src = prev;
      } else {
        try { historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)]; } catch {}
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Helpers
  const pushState = () => {
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;
    try {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      historyRef.current.push(img);
      if (historyRef.current.length > 30) historyRef.current.shift();
    } catch {}
  };

  const redrawPlacing = (p: Placing) => {
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;
    const r = canvas.getBoundingClientRect();

    // dibuja snapshot base
    if (snapshotImgRef.current) {
      ctx.clearRect(0, 0, r.width, r.height);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, r.width, r.height);
      ctx.drawImage(snapshotImgRef.current, 0, 0, r.width, r.height);
    }
    // dibuja la imagen en colocación
    ctx.drawImage(p.img, p.x, p.y, p.w, p.h);

    // guía sutil alrededor de la imagen
    ctx.save();
    ctx.strokeStyle = "#2563eb";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x, p.y, p.w, p.h);
    ctx.restore();
  };

  // Eventos de puntero (pincel o mover imagen)
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;

    const getPos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const drawLine = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    };

    const onDown = (e: PointerEvent) => {
      // Si estamos colocando una imagen: iniciar drag si clic dentro
      if (placing) {
        const pos = getPos(e);
        if (
          pos.x >= placing.x && pos.x <= placing.x + placing.w &&
          pos.y >= placing.y && pos.y <= placing.y + placing.h
        ) {
          draggingImgRef.current = true;
          dragOffsetRef.current = { x: pos.x - placing.x, y: pos.y - placing.y };
        }
        return;
      }

      // Pincel normal
      drawingRef.current = true;
      canvas.setPointerCapture?.(e.pointerId);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = size;
      ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over"; // GOMA ON usa destination-out
      ctx.strokeStyle = color;
      lastRef.current = getPos(e);
      pushState();
    };

    const onMove = (e: PointerEvent) => {
      if (placing && draggingImgRef.current) {
        const pos = getPos(e);
        const next = { ...placing, x: pos.x - dragOffsetRef.current.x, y: pos.y - dragOffsetRef.current.y };
        setPlacing(next);
        redrawPlacing(next);
        return;
      }

      if (!drawingRef.current) return;
      const p = getPos(e);
      drawLine(lastRef.current, p);
      lastRef.current = p;
    };

    const stop = () => {
      draggingImgRef.current = false;
      drawingRef.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (!placing) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.05 : 0.95;
      const cx = placing.x + placing.w / 2;
      const cy = placing.y + placing.h / 2;
      const nw = Math.max(32, placing.w * factor);
      const nh = Math.max(32, placing.h * factor);
      const nx = cx - nw / 2;
      const ny = cy - nh / 2;
      const next = { ...placing, x: nx, y: ny, w: nw, h: nh };
      setPlacing(next);
      redrawPlacing(next);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointerleave", stop);
    canvas.addEventListener("pointercancel", stop);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", stop);
      canvas.removeEventListener("pointerleave", stop);
      canvas.removeEventListener("pointercancel", stop);
      canvas.removeEventListener("wheel", onWheel as any);
    };
  }, [size, color, isEraser, placing]);

  // Drag & drop de imagen
  useEffect(() => {
    const container = containerRef.current!;
    const onDragOver = (e: DragEvent) => { e.preventDefault(); };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      if (!e.dataTransfer || e.dataTransfer.files.length === 0) return;
      const file = e.dataTransfer.files[0];
      if (!file.type.startsWith("image/")) return;
      startPlacingFromFile(file);
    };
    container.addEventListener("dragover", onDragOver);
    container.addEventListener("drop", onDrop);
    return () => {
      container.removeEventListener("dragover", onDragOver);
      container.removeEventListener("drop", onDrop);
    };
  }, []);

  // Acciones principales
  const undo = () => {
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;
    if (historyRef.current.length <= 1) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1];
    ctx.putImageData(prev, 0, 0);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;
    const r = canvas.getBoundingClientRect();
    try { historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height)); } catch {}
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, r.width, r.height);
    ctx.restore();
  };

  const savePNG = () => {
    const link = document.createElement("a");
    link.download = `paint-${Date.now()}.png`;
    link.href = canvasRef.current!.toDataURL("image/png");
    link.click();
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const openFilePicker = () => fileInputRef.current?.click();

  const startPlacingFromFile = (file: File) => {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();

    // snapshot base para poder "previsualizar" sin destruir el dibujo
    const snapshotURL = canvas.toDataURL();
    snapshotURLRef.current = snapshotURL;
    snapshotImgRef.current = new Image();
    snapshotImgRef.current.src = snapshotURL;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      // tamaño inicial: que entre al 70% del lienzo manteniendo aspecto
      const maxW = r.width * 0.7;
      const maxH = r.height * 0.7;
      const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      const w = Math.max(32, img.naturalWidth * ratio);
      const h = Math.max(32, img.naturalHeight * ratio);
      const x = (r.width - w) / 2;
      const y = (r.height - h) / 2;
      const p: Placing = { img, url, x, y, w, h };
      setPlacing(p);
      // cuando el snapshot termine de cargar, redibuja (si aún estamos colocando)
      snapshotImgRef.current!.onload = () => { if (placing || p) redrawPlacing(p); };
      redrawPlacing(p);
    };
    img.src = url;
  };

  const confirmPlace = () => {
    if (!placing) return;
    // dibuja una última vez y confirma sobre el lienzo
    redrawPlacing(placing);
    pushState();
    URL.revokeObjectURL(placing.url);
    setPlacing(null);
    snapshotURLRef.current = null;
    snapshotImgRef.current = null;
  };

  const cancelPlace = () => {
    if (!placing) return;
    // restaurar snapshot base
    const canvas = canvasRef.current!;
    const ctx = ctxRef.current!;
    const r = canvas.getBoundingClientRect();
    if (snapshotImgRef.current) {
      ctx.clearRect(0, 0, r.width, r.height);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, r.width, r.height);
      ctx.drawImage(snapshotImgRef.current, 0, 0, r.width, r.height);
    }
    URL.revokeObjectURL(placing.url);
    setPlacing(null);
    snapshotURLRef.current = null;
    snapshotImgRef.current = null;
  };

  const onFileChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return;
    startPlacingFromFile(f);
    // limpia el input para permitir volver a cargar la misma imagen si se desea
    e.currentTarget.value = "";
  };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 12,
      padding: 16,
      background: "#e5e7eb" // gris claro
    }}>
      <h1 style={{ margin: 0 }}>Paint Mini</h1>

      {/* Toolbar */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", width: "80vw", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <label style={{ fontSize: 14, fontWeight: 500, color: "#374151" }}>Color</label>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 32, height: 32, border: "none", background: "none", cursor: "pointer" }} />

          <label style={{ fontSize: 14, marginLeft: 12, fontWeight: 500, color: "#374151" }}>Tamaño</label>
          <input type="range" min={1} max={40} value={size} onChange={(e) => setSize(parseInt(e.target.value))} style={{ accentColor: "#2563eb" }} />
          <span style={{ fontSize: 14, fontWeight: 500, color: "#2563eb" }}>{size}</span>

          <button onClick={() => setIsEraser(v => !v)} style={{ padding: "6px 14px", borderRadius: 8, border: isEraser ? "2px solid #2563eb" : "1px solid #ddd", background: isEraser ? "#2563eb" : "#fff", color: isEraser ? "#fff" : "#2563eb", fontWeight: 600, boxShadow: isEraser ? "0 2px 8px rgba(37,99,235,0.08)" : "none" }}>
            {isEraser ? "Goma ON" : "Goma OFF"}
          </button>

          <button onClick={openFilePicker} style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #2563eb", background: "#2563eb", color: "#fff", fontWeight: 600 }}>Importar imagen</button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChange} hidden />
          <span style={{ fontSize: 12, opacity: 0.7, marginLeft: 8 }}>(o arrastra una imagen al lienzo)</span>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={undo} style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #f59e42", background: "#f59e42", color: "#fff", fontWeight: 600 }}>Deshacer</button>
          <button onClick={clearCanvas} style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #ef4444", background: "#ef4444", color: "#fff", fontWeight: 600 }}>Limpiar</button>
          <button onClick={savePNG} style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #10b981", background: "#10b981", color: "#fff", fontWeight: 600 }}>Guardar PNG</button>
        </div>
      </div>

      {/* Contenedor 80% viewport */}
      <div
        ref={containerRef}
        style={{
          width: "80vw",
          height: "80vh", // 80% del alto de la ventana
          background: "#fff",
          border: "1px solid #ddd",
          borderRadius: 12,
          boxShadow: "0 6px 18px rgba(0,0,0,0.08)",
          overflow: "hidden",
          position: "relative"
        }}
        title="Puedes arrastrar y soltar una imagen aquí"
      >
        <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", touchAction: "none", userSelect: "none" }} />
      </div>

      {/* Controles de colocación de imagen */}
      {placing && (
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={confirmPlace} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #16a34a", background: "#16a34a", color: "#fff" }}>Fijar imagen</button>
          <button onClick={cancelPlace} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #ddd", background: "#fff" }}>Cancelar</button>
          <span style={{ fontSize: 12, opacity: 0.75 }}>Consejo: mueve con el mouse y cambia tamaño con la rueda.</span>
        </div>
      )}
    </div>
  );
}


