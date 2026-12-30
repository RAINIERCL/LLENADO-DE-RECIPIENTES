import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BookmarkCheck,
  Camera,
  Droplets,
  ImagePlus,
  Pause,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildCustomVessel,
  computeVesselTable,
  getStateAtTime,
  getTotalFillTime,
} from '../math/vesselPhysics';
import { SavedCustomVessel } from '../storage/localStore';
import { DEFAULT_VESSEL_COLOR, VESSEL_COLOR_PALETTE } from '../math/vesselColors';
import {
  ContourPoint,
  PhotoFrameBounds,
  extractPhotoContour,
  halfWidthsToRadiiCm,
} from '../utils/photoContour';
import { VesselVisual } from './VesselVisual';
import { HeightTimeGraph } from './HeightTimeGraph';

interface PhotoVesselCreatorProps {
  savedCount: number;
  onSaveVessel: (vessel: SavedCustomVessel) => void;
  onOpenInLab: (id: string) => void;
}

interface EditableNode {
  id: string;
  /** Normalized height [0..1] from Base (0) to Boca (1) */
  hFrac: number;
  /** Normalized half-width [0.04..0.46] relative to image width */
  hwPct: number;
}

type DragTarget =
  | { kind: 'top' }
  | { kind: 'bottom' }
  | { kind: 'center' }
  | { kind: 'node'; nodeId: string; role: 'base' | 'rim' | 'interior' };

const DETECT_LEVELS = 17;
const PREVIEW_FLOW_RATE = 100;
const MAX_NODES = 16;

let nextNodeCounter = 1;
function makeNodeId(): string {
  return `pt-${nextNodeCounter++}`;
}

function pointsToEditableNodes(points: ContourPoint[]): EditableNode[] {
  const sorted = [...points].sort((a, b) => a.hFrac - b.hFrac);
  if (sorted.length < 2) {
    return [
      { id: makeNodeId(), hFrac: 0, hwPct: 0.2 },
      { id: makeNodeId(), hFrac: 1, hwPct: 0.2 },
    ];
  }
  return sorted.map((p, idx) => ({
    id: makeNodeId(),
    hFrac: idx === 0 ? 0 : idx === sorted.length - 1 ? 1 : Math.max(0.02, Math.min(0.98, p.hFrac)),
    hwPct: Math.max(0.04, Math.min(0.46, p.hwPct)),
  }));
}

export const PhotoVesselCreator: React.FC<PhotoVesselCreatorProps> = ({
  savedCount,
  onSaveVessel,
  onOpenInLab,
}) => {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const svgOverlayRef = useRef<SVGSVGElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraSessionRef = useRef<number>(0);

  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 400, h: 520 });
  const [bounds, setBounds] = useState<PhotoFrameBounds>({
    topPct: 0.14,
    bottomPct: 0.86,
    centerXPct: 0.5,
  });
  const [nodes, setNodes] = useState<EditableNode[]>(() =>
    pointsToEditableNodes([
      { hFrac: 0, hwPct: 0.2 },
      { hFrac: 0.5, hwPct: 0.22 },
      { hFrac: 1, hwPct: 0.2 },
    ])
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(42);
  const [smooth, setSmooth] = useState<boolean>(true);
  const [shellColor, setShellColor] = useState<string>(DEFAULT_VESSEL_COLOR);
  const [vesselName, setVesselName] = useState<string>('');
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [detectionConfidence, setDetectionConfidence] = useState<'high' | 'medium' | 'low'>('high');
  const [hasManualNodeEdits, setHasManualNodeEdits] = useState<boolean>(false);

  const boundsRef = useRef<PhotoFrameBounds>(bounds);
  boundsRef.current = bounds;

  // Live in-app camera state
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isCameraLoading, setIsCameraLoading] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Live preview faucet state
  const [isFlowing, setIsFlowing] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const closeCamera = useCallback(() => {
    cameraSessionRef.current += 1;
    stopCameraStream();
    setIsCameraOpen(false);
    setIsCameraLoading(false);
  }, [stopCameraStream]);

  useEffect(() => {
    return () => {
      cameraSessionRef.current += 1;
      stopCameraStream();
    };
  }, [stopCameraStream]);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [photoUrl]);

  useEffect(() => {
    if (!saveMessage) return;
    const t = window.setTimeout(() => setSaveMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [saveMessage]);

  const sortedNodes = useMemo(
    () => [...nodes].sort((a, b) => a.hFrac - b.hFrac),
    [nodes]
  );

  const nodeHeights = useMemo(
    () =>
      sortedNodes.map((n, idx) =>
        idx === 0 ? 0 : idx === sortedNodes.length - 1 ? 1 : Number(n.hFrac.toFixed(4))
      ),
    [sortedNodes]
  );

  const radiiCm = useMemo(
    () =>
      halfWidthsToRadiiCm(
        sortedNodes.map((n) => n.hwPct),
        imgDims.w,
        imgDims.h,
        bounds
      ),
    [sortedNodes, imgDims, bounds]
  );

  const previewVessel = useMemo(() => {
    const base = buildCustomVessel(radiiCm, smooth, nodeHeights, shellColor);
    const label = vesselName.trim() || 'Recipiente desde foto';
    return {
      ...base,
      name: label,
      shortName: label.length > 14 ? `${label.slice(0, 13)}…` : label,
    };
  }, [radiiCm, smooth, nodeHeights, shellColor, vesselName]);

  const previewTable = useMemo(() => computeVesselTable(previewVessel, false), [previewVessel]);
  const totalTime = getTotalFillTime(previewTable, PREVIEW_FLOW_RATE);

  const lastFrameRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isFlowing) {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const step = (ts: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = ts;
      const dt = Math.min(0.08, (ts - lastFrameRef.current) / 1000);
      lastFrameRef.current = ts;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= totalTime) {
          setIsFlowing(false);
          return totalTime;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isFlowing, totalTime]);

  const selectedIndex = useMemo(
    () => sortedNodes.findIndex((n) => n.id === selectedNodeId),
    [sortedNodes, selectedNodeId]
  );
  const canDeleteSelected =
    selectedIndex > 0 && selectedIndex < sortedNodes.length - 1 && sortedNodes.length > 2;

  const handleDeleteNodeById = useCallback((nodeId: string) => {
    setNodes((prev) => {
      const ordered = [...prev].sort((a, b) => a.hFrac - b.hFrac);
      const idx = ordered.findIndex((n) => n.id === nodeId);
      if (idx <= 0 || idx >= ordered.length - 1 || ordered.length <= 2) {
        return prev;
      }
      return ordered.filter((n) => n.id !== nodeId);
    });
    setSelectedNodeId((curr) => (curr === nodeId ? null : curr));
    setHasManualNodeEdits(true);
    setIsFlowing(false);
    setCurrentTime(0);
  }, []);

  // Keyboard Delete/Backspace deletes the currently selected interior point
  useEffect(() => {
    if (!photoUrl || !canDeleteSelected || !selectedNodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteNodeById(selectedNodeId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photoUrl, canDeleteSelected, selectedNodeId, handleDeleteNodeById]);

  const handleAddNodeAt = useCallback(
    (hFracRaw: number, hwPctRaw: number): string | null => {
      if (sortedNodes.length >= MAX_NODES) return null;
      const hFrac = Math.max(0.03, Math.min(0.97, hFracRaw));
      const hwPct = Math.max(0.04, Math.min(0.46, hwPctRaw));
      const newId = makeNodeId();
      setNodes((prev) => [...prev, { id: newId, hFrac, hwPct }].sort((a, b) => a.hFrac - b.hFrac));
      setSelectedNodeId(newId);
      setHasManualNodeEdits(true);
      setIsFlowing(false);
      setCurrentTime(0);
      return newId;
    },
    [sortedNodes.length]
  );

  const handleAddNodeSmart = () => {
    if (sortedNodes.length >= MAX_NODES) return;
    // Insert midpoint of the largest vertical gap (or just above the selected node)
    let bestIdx = 0;
    let bestGap = -1;
    if (selectedIndex >= 0 && selectedIndex < sortedNodes.length - 1) {
      bestIdx = selectedIndex;
    } else {
      for (let i = 0; i < sortedNodes.length - 1; i++) {
        const gap = sortedNodes[i + 1].hFrac - sortedNodes[i].hFrac;
        if (gap > bestGap) {
          bestGap = gap;
          bestIdx = i;
        }
      }
    }
    const a = sortedNodes[bestIdx];
    const b = sortedNodes[bestIdx + 1];
    handleAddNodeAt((a.hFrac + b.hFrac) * 0.5, (a.hwPct + b.hwPct) * 0.5);
  };

  const runAutoDetect = useCallback(
    (
      img: HTMLImageElement,
      frame: PhotoFrameBounds,
      sens: number,
      autoFrame = false
    ) => {
      const result = extractPhotoContour(img, frame, DETECT_LEVELS, sens, autoFrame);
      if (autoFrame) {
        setBounds(result.bounds);
        boundsRef.current = result.bounds;
        setShellColor(result.dominantColor);
      }
      setNodes(pointsToEditableNodes(result.simplifiedPoints));
      setSelectedNodeId(null);
      setDetectionConfidence(result.confidence);
      setHasManualNodeEdits(false);
      setIsFlowing(false);
      setCurrentTime(0);
    },
    []
  );

  const loadImageFromUrl = useCallback(
    (nextUrl: string) => {
      const img = new Image();
      img.onload = () => {
        loadedImgRef.current = img;
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 520;
        const defaultBounds: PhotoFrameBounds = {
          topPct: 0.14,
          bottomPct: 0.86,
          centerXPct: 0.5,
        };
        setImgDims({ w, h });
        setBounds(defaultBounds);
        boundsRef.current = defaultBounds;
        setPhotoUrl(nextUrl);
        setLastSavedId(null);
        setSaveMessage(null);
        setCameraError(null);
        setSelectedNodeId(null);
        runAutoDetect(img, defaultBounds, sensitivity, true);
      };
      img.src = nextUrl;
    },
    [runAutoDetect, sensitivity]
  );

  const handleCancelPhoto = useCallback(() => {
    closeCamera();
    loadedImgRef.current = null;
    setPhotoUrl(null);
    setDragTarget(null);
    setSelectedNodeId(null);
    setIsFlowing(false);
    setCurrentTime(0);
    setLastSavedId(null);
    setSaveMessage(null);
    setCameraError(null);
    setHasManualNodeEdits(false);
    setVesselName('');
  }, [closeCamera]);

  const handleLoadFile = (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    closeCamera();
    const nextUrl = URL.createObjectURL(file);
    loadImageFromUrl(nextUrl);
  };

  const openLiveCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      const sessionId = ++cameraSessionRef.current;
      setCameraError(null);
      stopCameraStream();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Tu navegador o ventana incrustada no permite abrir la cámara en vivo. Puedes subir una imagen o usar la cámara del celular.'
        );
        return;
      }

      setIsCameraOpen(true);
      setIsCameraLoading(true);
      setIsFlowing(false);

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (sessionId !== cameraSessionRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setIsCameraLoading(false);
      } catch (err) {
        if (sessionId !== cameraSessionRef.current) return;
        stopCameraStream();
        setIsCameraOpen(false);
        setIsCameraLoading(false);

        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          setCameraError(
            'No se otorgó permiso para usar la cámara (o la página está en un marco sin permiso de cámara). Autorízala en el navegador o sube una foto desde tu dispositivo.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError(
            'No se detectó ninguna cámara conectada en este equipo. Puedes subir una foto desde tus archivos.'
          );
        } else {
          setCameraError(
            'No se pudo encender la cámara en este dispositivo. Puedes subir una imagen desde tus archivos.'
          );
        }
      }
    },
    [facingMode, stopCameraStream]
  );

  useEffect(() => {
    if (isCameraOpen && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraOpen, isCameraLoading]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        closeCamera();
        const nextUrl = URL.createObjectURL(blob);
        loadImageFromUrl(nextUrl);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    openLiveCamera(nextFacing);
  };

  // Pointer interaction on the photo SVG overlay — full 2D freedom for all points!
  const updateDragFromClient = (clientX: number, clientY: number, target: DragTarget) => {
    const svg = svgOverlayRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height));

    setIsFlowing(false);
    setCurrentTime(0);

    if (target.kind === 'top') {
      setBounds((prev) => {
        const next = {
          ...prev,
          topPct: Math.max(0.03, Math.min(prev.bottomPct - 0.16, ny)),
        };
        boundsRef.current = next;
        return next;
      });
    } else if (target.kind === 'bottom') {
      setBounds((prev) => {
        const next = {
          ...prev,
          bottomPct: Math.min(0.97, Math.max(prev.topPct + 0.16, ny)),
        };
        boundsRef.current = next;
        return next;
      });
    } else if (target.kind === 'center') {
      setBounds((prev) => {
        const next = {
          ...prev,
          centerXPct: Math.max(0.2, Math.min(0.8, nx)),
        };
        boundsRef.current = next;
        return next;
      });
    } else if (target.kind === 'node') {
      const b = boundsRef.current;
      const clampedHw = Math.max(0.04, Math.min(0.46, Math.abs(nx - b.centerXPct)));
      setHasManualNodeEdits(true);

      if (target.role === 'rim') {
        // Rim node moves freely in X (width) AND vertically adjusts Boca 20 cm!
        setBounds((prev) => {
          const next = {
            ...prev,
            topPct: Math.max(0.03, Math.min(prev.bottomPct - 0.16, ny)),
          };
          boundsRef.current = next;
          return next;
        });
        setNodes((prev) =>
          prev.map((n) => (n.id === target.nodeId ? { ...n, hFrac: 1, hwPct: clampedHw } : n))
        );
      } else if (target.role === 'base') {
        // Base node moves freely in X (width) AND vertically adjusts Base 0 cm!
        setBounds((prev) => {
          const next = {
            ...prev,
            bottomPct: Math.min(0.97, Math.max(prev.topPct + 0.16, ny)),
          };
          boundsRef.current = next;
          return next;
        });
        setNodes((prev) =>
          prev.map((n) => (n.id === target.nodeId ? { ...n, hFrac: 0, hwPct: clampedHw } : n))
        );
      } else {
        // Interior node moves completely freely in BOTH X (width) and Y (height)!
        const span = Math.max(0.05, b.bottomPct - b.topPct);
        const hFrac = Math.max(0.025, Math.min(0.975, (b.bottomPct - ny) / span));
        setNodes((prev) =>
          prev
            .map((n) => (n.id === target.nodeId ? { ...n, hFrac, hwPct: clampedHw } : n))
            .sort((a, bNode) => a.hFrac - bNode.hFrac)
        );
      }
    }
  };

  const handlePointerEnd = () => {
    const finished = dragTarget;
    setDragTarget(null);
    if (
      finished &&
      finished.kind !== 'node' &&
      !hasManualNodeEdits &&
      loadedImgRef.current
    ) {
      runAutoDetect(loadedImgRef.current, boundsRef.current, sensitivity, false);
    }
  };

  // Click directly on the left or right blue wall segment to insert a new point right there
  const handleWallPointerDown = (e: React.PointerEvent<SVGPathElement>) => {
    e.stopPropagation();
    const svg = svgOverlayRef.current;
    if (!svg || sortedNodes.length >= MAX_NODES) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
    const b = boundsRef.current;
    const span = Math.max(0.05, b.bottomPct - b.topPct);
    const hFrac = Math.max(0.03, Math.min(0.97, (b.bottomPct - ny) / span));
    const hwPct = Math.max(0.04, Math.min(0.46, Math.abs(nx - b.centerXPct)));
    const newId = handleAddNodeAt(hFrac, hwPct);
    if (newId) {
      svg.setPointerCapture(e.pointerId);
      setDragTarget({ kind: 'node', nodeId: newId, role: 'interior' });
    }
  };

  // Build SVG geometry for traced silhouette directly in image coordinates
  const overlayGeometry = useMemo(() => {
    const { w, h } = imgDims;
    const cx = bounds.centerXPct * w;
    const topY = bounds.topPct * h;
    const bottomY = bounds.bottomPct * h;
    const spanY = bottomY - topY;

    const geomNodes = sortedNodes.map((node, idx) => {
      const y = bottomY - node.hFrac * spanY;
      const dx = node.hwPct * w;
      const role: 'base' | 'rim' | 'interior' =
        idx === 0 ? 'base' : idx === sortedNodes.length - 1 ? 'rim' : 'interior';
      return {
        id: node.id,
        idx,
        role,
        y,
        leftX: cx - dx,
        rightX: cx + dx,
      };
    });

    const leftWallD = geomNodes
      .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.leftX.toFixed(1)} ${n.y.toFixed(1)}`)
      .join(' ');
    const rightWallD = geomNodes
      .map((n, i) => `${i === 0 ? 'M' : 'L'} ${n.rightX.toFixed(1)} ${n.y.toFixed(1)}`)
      .join(' ');
    const rightRev = [...geomNodes]
      .reverse()
      .map((n) => `L ${n.rightX.toFixed(1)} ${n.y.toFixed(1)}`)
      .join(' ');
    const fillPathD = `${leftWallD} ${rightRev} Z`;

    return { cx, topY, bottomY, nodes: geomNodes, leftWallD, rightWallD, fillPathD };
  }, [imgDims, bounds, sortedNodes]);

  const handleSavePhotoVessel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = vesselName.trim() || `Foto recipiente ${savedCount + 1}`;
    const id = `custom-photo-${Date.now()}`;
    onSaveVessel({
      id,
      name: cleanName,
      radii: radiiCm,
      heights: nodeHeights,
      color: shellColor,
      smooth,
      source: 'photo',
      createdAt: Date.now(),
    });
    setVesselName(cleanName);
    setLastSavedId(id);
    setSaveMessage(`Guardado «${cleanName}» en tu dispositivo · ya disponible en el Laboratorio`);
  };

  const state = getStateAtTime(previewVessel, previewTable, currentTime, PREVIEW_FLOW_RATE);
  const isFull = currentTime >= totalTime - 0.01;
  const handleScale = Math.max(imgDims.w, imgDims.h) / 420;

  return (
    <div className="space-y-5">
      {/* Hidden native inputs (gallery upload + mobile native camera fallback) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleLoadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleLoadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {isCameraOpen ? (
        /* Live In-App Camera Viewfinder */
        <section className="bg-white border border-slate-200 rounded-xl p-5 max-w-2xl mx-auto">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Cámara en vivo</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Centra el recipiente frente a la cámara sobre un fondo liso y presiona Capturar.
              </p>
            </div>
            <button
              type="button"
              onClick={closeCamera}
              aria-label="Cerrar cámara"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mt-4 rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center min-h-[320px] max-h-[460px]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full max-h-[460px] object-contain ${
                facingMode === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />

            {!isCameraLoading && (
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-white/60" />
                <div className="absolute left-6 right-6 top-[14%] border-t border-dashed border-emerald-400/80">
                  <span className="inline-block bg-emerald-600/85 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-b">
                    Boca
                  </span>
                </div>
                <div className="absolute left-6 right-6 bottom-[14%] border-b border-dashed border-amber-400/80">
                  <span className="inline-block bg-amber-600/85 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-t">
                    Base
                  </span>
                </div>
              </div>
            )}

            {isCameraLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 text-white text-sm">
                Encendiendo cámara…
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleSwitchCamera}
              disabled={isCameraLoading}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Voltear cámara
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeCamera}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCaptureFrame}
                disabled={isCameraLoading}
                className="px-5 py-2 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                Capturar foto
              </button>
            </div>
          </div>
        </section>
      ) : !photoUrl ? (
        /* Empty Capture / Upload Stage */
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            handleLoadFile(e.dataTransfer.files?.[0]);
          }}
          className={`bg-white border-2 border-dashed rounded-xl p-8 sm:p-12 text-center transition-colors ${
            isDraggingFile ? 'border-sky-500 bg-sky-50/50' : 'border-slate-300'
          }`}
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <Camera className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">
            Convierte una foto real en un recipiente interactivo
          </h2>
          <p className="mt-2 max-w-xl mx-auto text-sm text-slate-600 leading-relaxed">
            Toma una foto de frente a cualquier vaso, botella, termo o taza (sin usar IA). La app
            detecta la silueta por contraste y te deja mover, crear o eliminar puntos libremente
            sobre la foto para obtener su gráfica exacta.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openLiveCamera()}
              className="px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Tomar foto con cámara
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Subir imagen del dispositivo
            </button>
          </div>

          {cameraError && (
            <div className="mt-5 max-w-lg mx-auto rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs text-amber-900 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{cameraError}</p>
              </div>
              <div className="flex flex-wrap gap-2 pl-6">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                >
                  Abrir selector / cámara nativa
                </button>
              </div>
            </div>
          )}

          <div className="mt-6 text-xs text-slate-500 flex flex-wrap items-center justify-center gap-2">
            <span>Consejo: fotografía de frente a la altura del objeto</span>
            <span aria-hidden="true">·</span>
            <span>Fondo liso y contrastante mejora la detección automática</span>
            <span aria-hidden="true">·</span>
            <span>100% local en tu navegador</span>
          </div>
        </section>
      ) : (
        /* Interactive Freeform Photo Tracer + Live Mathematical Preview */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Photo with Freeform 2D Interactive Contour Overlay */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  1. Ajusta el contorno sobre tu foto
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Arrastra puntos en cualquier dirección · Clic en el borde azul agrega · Doble clic elimina.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openLiveCamera()}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  Nueva foto
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Cambiar
                </button>
                <button
                  type="button"
                  onClick={handleCancelPhoto}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Cancelar
                </button>
              </div>
            </div>

            {cameraError && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{cameraError}</span>
              </div>
            )}

            {detectionConfidence === 'low' && !hasManualNodeEdits && (
              <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                Contraste suave detectado: alinea el eje, boca y base o arrastra/agrega puntos
                azules directamente sobre el borde del recipiente.
              </div>
            )}

            {/* Point Editing Bar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddNodeSmart}
                  disabled={sortedNodes.length >= MAX_NODES}
                  className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 font-semibold hover:bg-sky-100 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Agregar punto
                </button>
                <button
                  type="button"
                  onClick={() => selectedNodeId && handleDeleteNodeById(selectedNodeId)}
                  disabled={!canDeleteSelected}
                  title={
                    canDeleteSelected
                      ? 'Eliminar el punto seleccionado (también puedes hacer doble clic o presionar Supr)'
                      : 'Selecciona un punto intermedio para eliminarlo'
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-medium hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:border-slate-200 disabled:hover:text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Eliminar punto
                </button>
              </div>
              <span className="font-mono tabular-nums text-slate-500">
                {sortedNodes.length} {sortedNodes.length === 1 ? 'punto' : 'puntos'}
              </span>
            </div>

            {/* Photo Canvas + Synchronized 1:1 Freeform SVG Overlay */}
            <div className="mt-3 flex justify-center bg-slate-900/5 rounded-lg p-2">
              <div
                className="relative inline-block max-w-full select-none"
                style={{ maxHeight: '460px' }}
              >
                <img
                  src={photoUrl}
                  alt="Fotografía del recipiente capturada para extraer su contorno"
                  className="block max-h-[440px] w-auto h-auto rounded-md object-contain pointer-events-none"
                />

                <svg
                  ref={svgOverlayRef}
                  viewBox={`0 0 ${imgDims.w} ${imgDims.h}`}
                  className="absolute inset-0 w-full h-full touch-none"
                  onPointerDown={() => setSelectedNodeId(null)}
                  onPointerMove={(e) => {
                    if (!dragTarget) return;
                    updateDragFromClient(e.clientX, e.clientY, dragTarget);
                  }}
                  onPointerUp={handlePointerEnd}
                  onPointerCancel={handlePointerEnd}
                >
                  {/* Translucent vessel interior fill */}
                  <path
                    d={overlayGeometry.fillPathD}
                    fill="#0284c7"
                    fillOpacity="0.2"
                    stroke="none"
                    pointerEvents="none"
                  />

                  {/* Clickable left & right contour walls (click anywhere on wall to insert a new point) */}
                  <path
                    d={overlayGeometry.leftWallD}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth={2.8 * handleScale}
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />
                  <path
                    d={overlayGeometry.rightWallD}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth={2.8 * handleScale}
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />
                  {/* Generous transparent hit area along both walls for effortless point creation */}
                  <path
                    d={overlayGeometry.leftWallD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18 * handleScale}
                    className="cursor-copy"
                    onPointerDown={handleWallPointerDown}
                  />
                  <path
                    d={overlayGeometry.rightWallD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={18 * handleScale}
                    className="cursor-copy"
                    onPointerDown={handleWallPointerDown}
                  />

                  {/* Vertical Symmetry Axis */}
                  <line
                    x1={overlayGeometry.cx}
                    y1={0}
                    x2={overlayGeometry.cx}
                    y2={imgDims.h}
                    stroke="#f8fafc"
                    strokeWidth={2.5 * handleScale}
                    strokeDasharray={`${6 * handleScale} ${5 * handleScale}`}
                    opacity="0.9"
                    pointerEvents="none"
                  />
                  <line
                    x1={overlayGeometry.cx}
                    y1={0}
                    x2={overlayGeometry.cx}
                    y2={imgDims.h}
                    stroke="#0f172a"
                    strokeWidth={1.3 * handleScale}
                    strokeDasharray={`${6 * handleScale} ${5 * handleScale}`}
                    pointerEvents="none"
                  />

                  {/* Top Rim Guide Line (Boca 20 cm) */}
                  <g
                    className="cursor-ns-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: 'top' });
                    }}
                  >
                    <line
                      x1={0}
                      y1={overlayGeometry.topY}
                      x2={imgDims.w}
                      y2={overlayGeometry.topY}
                      stroke="transparent"
                      strokeWidth={22 * handleScale}
                    />
                    <line
                      x1={0}
                      y1={overlayGeometry.topY}
                      x2={imgDims.w}
                      y2={overlayGeometry.topY}
                      stroke="#059669"
                      strokeWidth={2.4 * handleScale}
                      strokeDasharray={`${5 * handleScale} ${4 * handleScale}`}
                    />
                    <rect
                      x={8 * handleScale}
                      y={overlayGeometry.topY - 12 * handleScale}
                      width={74 * handleScale}
                      height={18 * handleScale}
                      rx={4 * handleScale}
                      fill="#059669"
                    />
                    <text
                      x={45 * handleScale}
                      y={overlayGeometry.topY + 0.5 * handleScale}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontWeight="700"
                      fontSize={10 * handleScale}
                      fontFamily="sans-serif"
                    >
                      Boca 20 cm
                    </text>
                  </g>

                  {/* Bottom Base Guide Line (Base 0 cm) */}
                  <g
                    className="cursor-ns-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: 'bottom' });
                    }}
                  >
                    <line
                      x1={0}
                      y1={overlayGeometry.bottomY}
                      x2={imgDims.w}
                      y2={overlayGeometry.bottomY}
                      stroke="transparent"
                      strokeWidth={22 * handleScale}
                    />
                    <line
                      x1={0}
                      y1={overlayGeometry.bottomY}
                      x2={imgDims.w}
                      y2={overlayGeometry.bottomY}
                      stroke="#d97706"
                      strokeWidth={2.4 * handleScale}
                      strokeDasharray={`${5 * handleScale} ${4 * handleScale}`}
                    />
                    <rect
                      x={8 * handleScale}
                      y={overlayGeometry.bottomY - 6 * handleScale}
                      width={68 * handleScale}
                      height={18 * handleScale}
                      rx={4 * handleScale}
                      fill="#d97706"
                    />
                    <text
                      x={42 * handleScale}
                      y={overlayGeometry.bottomY + 6.5 * handleScale}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontWeight="700"
                      fontSize={10 * handleScale}
                      fontFamily="sans-serif"
                    >
                      Base 0 cm
                    </text>
                  </g>

                  {/* Center Axis Drag Handle */}
                  <g
                    className="cursor-ew-resize"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: 'center' });
                    }}
                  >
                    <line
                      x1={overlayGeometry.cx}
                      y1={overlayGeometry.topY}
                      x2={overlayGeometry.cx}
                      y2={overlayGeometry.bottomY + 32 * handleScale}
                      stroke="transparent"
                      strokeWidth={20 * handleScale}
                    />
                    <rect
                      x={overlayGeometry.cx - 22 * handleScale}
                      y={overlayGeometry.bottomY + 14 * handleScale}
                      width={44 * handleScale}
                      height={18 * handleScale}
                      rx={4 * handleScale}
                      fill="#0f172a"
                    />
                    <text
                      x={overlayGeometry.cx}
                      y={overlayGeometry.bottomY + 26.5 * handleScale}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontWeight="700"
                      fontSize={10 * handleScale}
                      fontFamily="sans-serif"
                    >
                      ↔ Eje
                    </text>
                  </g>

                  {/* Freeform 2D Symmetric Draggable Edge Nodes */}
                  {overlayGeometry.nodes.map((node) => {
                    const isSelected = node.id === selectedNodeId;
                    const fillColor = isSelected ? '#f59e0b' : '#0284c7';
                    return (
                      <g key={node.id}>
                        <line
                          x1={node.leftX}
                          y1={node.y}
                          x2={node.rightX}
                          y2={node.y}
                          stroke={isSelected ? '#fbbf24' : '#ffffff'}
                          strokeWidth={(isSelected ? 1.8 : 1.1) * handleScale}
                          opacity={isSelected ? '0.95' : '0.65'}
                          pointerEvents="none"
                        />
                        {[node.leftX, node.rightX].map((cxPos, sideIdx) => (
                          <g key={sideIdx}>
                            {isSelected && (
                              <circle
                                cx={cxPos}
                                cy={node.y}
                                r={13 * handleScale}
                                fill="none"
                                stroke="#f59e0b"
                                strokeWidth={2 * handleScale}
                                opacity="0.85"
                                pointerEvents="none"
                              />
                            )}
                            <circle
                              cx={cxPos}
                              cy={node.y}
                              r={8.5 * handleScale}
                              fill={fillColor}
                              stroke="#ffffff"
                              strokeWidth={2.2 * handleScale}
                              className="cursor-move"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                e.currentTarget.setPointerCapture(e.pointerId);
                                setSelectedNodeId(node.id);
                                setDragTarget({
                                  kind: 'node',
                                  nodeId: node.id,
                                  role: node.role,
                                });
                              }}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                if (node.role === 'interior') {
                                  handleDeleteNodeById(node.id);
                                }
                              }}
                            />
                          </g>
                        ))}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Zero-AI Auto-Detection Controls */}
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (loadedImgRef.current) {
                        runAutoDetect(loadedImgRef.current, boundsRef.current, sensitivity, false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                    Detectar borde
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (loadedImgRef.current) {
                        runAutoDetect(
                          loadedImgRef.current,
                          { topPct: 0.14, bottomPct: 0.86, centerXPct: 0.5 },
                          sensitivity,
                          true
                        );
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Reencuadrar
                  </button>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSmooth(true)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      smooth ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Curvas suaves
                  </button>
                  <button
                    type="button"
                    onClick={() => setSmooth(false)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      !smooth ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Paredes rectas
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                  <label htmlFor="photo-sensitivity" className="font-medium">
                    Sensibilidad de contraste (sin IA)
                  </label>
                  <span className="font-mono tabular-nums text-slate-800">{sensitivity}</span>
                </div>
                <input
                  id="photo-sensitivity"
                  type="range"
                  min={15}
                  max={72}
                  step={1}
                  value={sensitivity}
                  onChange={(e) => {
                    const nextVal = parseInt(e.target.value, 10);
                    setSensitivity(nextVal);
                    if (loadedImgRef.current) {
                      runAutoDetect(loadedImgRef.current, boundsRef.current, nextVal, false);
                    }
                  }}
                  className="w-full h-2 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* RIGHT: Live Extracted Vessel Preview + Graph + Save Form */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  2. Vista previa física y guardado
                </h2>
                <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Capacidad {Math.round(previewTable.totalVolume)} mL · Llenado {totalTime.toFixed(1)} s
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (isFull) {
                      setCurrentTime(0);
                      setIsFlowing(true);
                    } else {
                      setIsFlowing((v) => !v);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isFlowing
                      ? 'bg-slate-900 text-white'
                      : 'bg-sky-600 text-white hover:bg-sky-700'
                  }`}
                >
                  {isFlowing ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      Pausar
                    </>
                  ) : (
                    <>
                      <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                      Probar grifo
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsFlowing(false);
                    setCurrentTime(0);
                  }}
                  aria-label="Reiniciar vista previa"
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5">
                <VesselVisual
                  vessel={previewVessel}
                  currentHeight={state.h}
                  isFlowing={isFlowing && !isFull}
                  flowRate={PREVIEW_FLOW_RATE}
                  compact
                  showMilestones={false}
                />
              </div>
              <div className="sm:col-span-7">
                <HeightTimeGraph
                  vesselA={previewVessel}
                  tableA={previewTable}
                  currentTime={currentTime}
                  flowRate={PREVIEW_FLOW_RATE}
                  onSeekTime={(t) => {
                    setIsFlowing(false);
                    setCurrentTime(Math.max(0, Math.min(totalTime, t)));
                  }}
                  showFullGhost
                  showSlopeTriangle={false}
                />
              </div>
            </div>

            {/* Color Picker (auto-detected from photo, editable) */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  Color del recipiente (tomado de tu foto)
                </span>
                <span className="text-[11px] text-slate-500">
                  Se vuelve translúcido al abrir el grifo
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {VESSEL_COLOR_PALETTE.map((swatch) => {
                  const active = shellColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => setShellColor(swatch.hex)}
                      title={swatch.label}
                      aria-label={`Color ${swatch.label}`}
                      className={`w-6 h-6 rounded-full border transition-transform ${
                        active
                          ? 'ring-2 ring-offset-1 ring-slate-900 scale-110 border-white'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
                <label
                  title="Elegir color personalizado"
                  className="w-6 h-6 rounded-full border border-slate-400 flex items-center justify-center text-[10px] font-bold text-white cursor-pointer hover:scale-105 overflow-hidden relative shadow-xs"
                  style={{ backgroundColor: shellColor }}
                >
                  <span className="drop-shadow-xs">+</span>
                  <input
                    type="color"
                    value={shellColor}
                    onChange={(e) => setShellColor(e.target.value)}
                    aria-label="Elegir color personalizado"
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Save Photo Vessel Form */}
            <form
              onSubmit={handleSavePhotoVessel}
              className="pt-4 border-t border-slate-100 space-y-3"
            >
              <label
                htmlFor="photo-vessel-name"
                className="block text-xs font-semibold text-slate-800"
              >
                Nombre para guardar este recipiente en tu catálogo
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="photo-vessel-name"
                  type="text"
                  maxLength={28}
                  value={vesselName}
                  onChange={(e) => setVesselName(e.target.value)}
                  placeholder="Ej. Mi termo azul / Botella de agua"
                  className="flex-1 min-w-[180px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  Guardar recipiente
                </button>
              </div>

              {saveMessage && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
                    <BookmarkCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{saveMessage}</span>
                  </p>
                  {lastSavedId && (
                    <button
                      type="button"
                      onClick={() => onOpenInLab(lastSavedId)}
                      className="text-xs font-semibold text-sky-700 hover:text-sky-900 inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      Abrir en el Laboratorio
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </form>
          </section>
        </div>
      )}
    </div>
  );
};
