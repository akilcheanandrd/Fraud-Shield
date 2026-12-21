import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import type { TransactionRecord } from '../types.ts';
import { useCurrency } from '../context/CurrencyContext.tsx';

interface FraudGlobe3DProps {
  transactions: TransactionRecord[];
  onSelectTransaction?: (tx: TransactionRecord) => void;
  heightClass?: string;
}

type CorridorFilter = 'all' | 'flagged' | 'cleared';

const HOME_HUB = { lat: 40.7128, lon: -74.006, label: 'Global Clearing Core' };

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function buildGlobeCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#0f1f4b');
  grad.addColorStop(0.5, '#132a63');
  grad.addColorStop(1, '#0b193c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle latitude/longitude graticule
  ctx.strokeStyle = 'rgba(99, 179, 237, 0.16)';
  ctx.lineWidth = 1;
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  for (let lon = -180; lon <= 180; lon += 20) {
    const x = ((lon + 180) / 360) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  // Stylized continent silhouettes for crisp spatial orientation
  ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.lineWidth = 1.6;

  const drawLand = (pts: Array<[number, number]>) => {
    ctx.beginPath();
    pts.forEach(([lon, lat], i) => {
      const x = ((lon + 180) / 360) * canvas.width;
      const y = ((90 - lat) / 180) * canvas.height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  // North America
  drawLand([[-168, 66], [-140, 70], [-95, 72], [-70, 62], [-56, 48], [-76, 35], [-82, 24], [-97, 22], [-105, 19], [-83, 9], [-92, 14], [-115, 31], [-125, 48], [-150, 60]]);
  // South America
  drawLand([[-80, 10], [-62, 10], [-36, -6], [-40, -22], [-55, -36], [-68, -54], [-75, -46], [-72, -20], [-81, -5]]);
  // Europe
  drawLand([[-10, 36], [-8, 43], [-4, 48], [6, 54], [14, 58], [28, 68], [42, 65], [38, 46], [26, 38], [14, 40], [4, 43]]);
  // Africa
  drawLand([[-16, 15], [-6, 35], [12, 36], [32, 31], [44, 12], [50, 2], [40, -16], [30, -33], [16, -34], [12, -16], [8, 4], [-8, 6]]);
  // Asia
  drawLand([[36, 42], [48, 66], [88, 72], [136, 70], [166, 62], [144, 46], [124, 34], [116, 20], [104, 2], [96, 16], [78, 8], [66, 24], [52, 25], [38, 34]]);
  // Australia
  drawLand([[114, -22], [130, -12], [144, -14], [154, -28], [146, -39], [130, -34], [115, -33]]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function FraudGlobe3D({
  transactions,
  onSelectTransaction,
  heightClass = 'h-[430px]',
}: FraudGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<CorridorFilter>('all');
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [selectedHub, setSelectedHub] = useState<TransactionRecord | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const { formatMoney } = useCurrency();

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const filteredTx = useMemo(() => {
    const base = transactions.slice(0, 36);
    if (filter === 'flagged') {
      return base.filter((t) => t.riskLevel !== 'Low Risk');
    }
    if (filter === 'cleared') {
      return base.filter((t) => t.riskLevel === 'Low Risk');
    }
    return base;
  }, [transactions, filter]);

  const summary = useMemo(() => {
    const high = filteredTx.filter((t) => t.riskLevel === 'High Risk').length;
    const med = filteredTx.filter((t) => t.riskLevel === 'Medium Risk').length;
    const low = filteredTx.filter((t) => t.riskLevel === 'Low Risk').length;
    return { high, med, low, total: filteredTx.length };
  }, [filteredTx]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(rendererInfo);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070d24');
    scene.fog = new THREE.FogExp2('#070d24', 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 640) / (container.clientHeight || 420),
      0.1,
      80
    );
    const initialPos = new THREE.Vector3(0.4, 2.0, 5.6);
    camera.position.copy(initialPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.1;
    controls.maxDistance = 9.5;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.55;

    resetCameraRef.current = () => {
      camera.position.copy(initialPos);
      controls.target.set(0, 0, 0);
      controls.update();
    };

    // Lighting rig: cool hemisphere + warm key + cyan rim
    const hemi = new THREE.HemisphereLight('#a5b4fc', '#0b1026', 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#fde68a', 1.65);
    key.position.set(6, 5, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#22d3ee', 1.2);
    rim.position.set(-5, 2, -4);
    scene.add(rim);

    // Ambient instanced starfield
    const starCount = isSoftwareGl ? 140 : 320;
    const starGeo = new THREE.OctahedronGeometry(0.028, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: '#c7d2fe' });
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      const r = 9 + Math.random() * 14;
      const phi = Math.acos(2 * Math.random() - 1);
      const theta = Math.random() * Math.PI * 2;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
      const s = 0.4 + Math.random() * 1.1;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
    }
    scene.add(stars);

    // Main composite globe assembly
    const globeGroup = new THREE.Group();
    const radius = 1.65;
    const globeTex = buildGlobeCanvasTexture();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    globeTex.anisotropy = maxAniso;

    const coreGeo = new THREE.SphereGeometry(radius, isSoftwareGl ? 32 : 56, isSoftwareGl ? 24 : 40);
    const coreMat = new THREE.MeshStandardMaterial({
      map: globeTex,
      roughness: 0.48,
      metalness: 0.25,
      emissive: new THREE.Color('#0c2661'),
      emissiveIntensity: 0.35,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);

    // Outer atmosphere halo shell
    const haloGeo = new THREE.SphereGeometry(radius * 1.045, 32, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.12,
      side: THREE.BackSide,
      depthWrite: false,
    });
    globeGroup.add(new THREE.Mesh(haloGeo, haloMat));

    // Composite orbital shield rings
    const ringGeo1 = new THREE.TorusGeometry(radius * 1.24, 0.012, 10, 96);
    const ringMat1 = new THREE.MeshStandardMaterial({
      color: '#6366f1',
      emissive: '#4f46e5',
      emissiveIntensity: 0.7,
      metalness: 0.8,
      roughness: 0.25,
    });
    const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
    ring1.rotation.x = Math.PI * 0.42;
    ring1.rotation.y = Math.PI * 0.14;
    globeGroup.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(radius * 1.38, 0.008, 8, 96);
    const ringMat2 = new THREE.MeshStandardMaterial({
      color: '#06b6d4',
      emissive: '#0891b2',
      emissiveIntensity: 0.65,
      metalness: 0.75,
      roughness: 0.3,
    });
    const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
    ring2.rotation.x = -Math.PI * 0.35;
    ring2.rotation.z = Math.PI * 0.22;
    globeGroup.add(ring2);

    // Home clearing core beacon (composite 3-part node)
    const homePos = latLonToVec3(HOME_HUB.lat, HOME_HUB.lon, radius + 0.02);
    const homeGroup = new THREE.Group();
    homeGroup.position.copy(homePos);
    homeGroup.lookAt(homePos.clone().multiplyScalar(2));
    homeGroup.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.055, 0.05, 16),
        new THREE.MeshStandardMaterial({ color: '#e0e7ff', metalness: 0.8, roughness: 0.2 })
      ).rotateX(Math.PI / 2)
    );
    homeGroup.add(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.01, 8, 24),
        new THREE.MeshBasicMaterial({ color: '#22d3ee' })
      )
    );
    globeGroup.add(homeGroup);

    // Corridors & traveling packet pulses
    const disposables: Array<{ dispose: () => void }> = [
      globeTex,
      starGeo,
      starMat,
      coreGeo,
      coreMat,
      haloGeo,
      haloMat,
      ringGeo1,
      ringMat1,
      ringGeo2,
      ringMat2,
    ];
    const pulseTracks: Array<{
      curve: THREE.QuadraticBezierCurve3;
      mesh: THREE.Mesh;
      speed: number;
      phase: number;
    }> = [];

    const pulseGeo = new THREE.SphereGeometry(0.028, 8, 8);
    disposables.push(pulseGeo);

    filteredTx.forEach((tx, idx) => {
      const destPos = latLonToVec3(tx.latitude, tx.longitude, radius + 0.015);
      const mid = homePos.clone().add(destPos).multiplyScalar(0.5);
      const lift = 1.24 + Math.min(0.65, homePos.distanceTo(destPos) * 0.16);
      mid.normalize().multiplyScalar(radius * lift);

      const curve = new THREE.QuadraticBezierCurve3(homePos, mid, destPos);
      const colorHex =
        tx.riskLevel === 'High Risk'
          ? '#f43f5e'
          : tx.riskLevel === 'Medium Risk'
            ? '#f59e0b'
            : '#10b981';

      const tubeGeo = new THREE.TubeGeometry(curve, isSoftwareGl ? 18 : 28, 0.0085, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: tx.riskLevel === 'High Risk' ? 0.92 : tx.riskLevel === 'Medium Risk' ? 0.72 : 0.42,
      });
      globeGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
      disposables.push(tubeGeo, tubeMat);

      // Composite beacon at destination
      const nodeGeo = new THREE.SphereGeometry(tx.riskLevel === 'High Risk' ? 0.042 : 0.028, 12, 12);
      const nodeMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: tx.riskLevel === 'High Risk' ? 1.2 : 0.65,
        roughness: 0.2,
      });
      const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
      nodeMesh.position.copy(destPos);
      nodeMesh.userData = { transaction: tx };
      globeGroup.add(nodeMesh);
      disposables.push(nodeGeo, nodeMat);

      // Traveling pulse bead
      const pulseMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
      globeGroup.add(pulseMesh);
      disposables.push(pulseMat);
      pulseTracks.push({
        curve,
        mesh: pulseMesh,
        speed: tx.riskLevel === 'High Risk' ? 0.34 : 0.2 + (idx % 5) * 0.03,
        phase: (idx * 0.17) % 1,
      });
    });

    scene.add(globeGroup);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const handlePointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(globeGroup.children, false);
      const txHit = hits.find((h) => h.object.userData?.transaction);
      if (txHit) {
        const tx = txHit.object.userData.transaction as TransactionRecord;
        setSelectedHub(tx);
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      const t = clock.getElapsedTime();
      controls.autoRotate = autoRotateRef.current;
      controls.update();

      ring1.rotation.z = t * 0.12;
      ring2.rotation.y = -t * 0.09;

      for (const track of pulseTracks) {
        const u = (track.phase + t * track.speed) % 1;
        track.curve.getPointAt(u, track.mesh.position);
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        window.setTimeout(() => {
          rafId = requestAnimationFrame(animate);
        }, 45);
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      controls.dispose();
      envTarget.dispose();
      pmrem.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [filteredTx]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-indigo-400/25 bg-[#070d24] shadow-xl">
      {/* Header Strip (no backdrop-filter over WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0b1330] px-5 py-3 text-white">
        <div>
          <h3 className="text-sm font-bold tracking-tight">3D Global Fraud Risk Corridors</h3>
          <p className="text-[11px] text-indigo-200/80">
            Interactive Three.js telemetry · Drag to orbit, click any city node to inspect
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium">
          <span className="flex items-center gap-1.5 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            Low ({summary.low})
          </span>
          <span className="flex items-center gap-1.5 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            Med ({summary.med})
          </span>
          <span className="flex items-center gap-1.5 text-rose-300">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            High ({summary.high})
          </span>
        </div>
      </div>

      {/* Isolated WebGL Canvas Mount */}
      <div className={`relative w-full ${heightClass}`}>
        {webglError ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-indigo-200">
            {webglError}
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Solid Node Quick Inspector */}
        {selectedHub && (
          <div className="absolute top-3 right-3 z-10 w-64 rounded-xl border border-cyan-400/35 bg-[#0c1638] p-3.5 text-xs text-white shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono font-bold text-cyan-300">{selectedHub.id}</div>
                <div className="mt-0.5 font-semibold">{selectedHub.location}, {selectedHub.country}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHub(null)}
                className="rounded px-1.5 py-0.5 text-[11px] text-indigo-200 hover:bg-white/10"
              >
                Close
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-white/10 pt-2 text-[11px]">
              <div>
                <div className="text-indigo-200/70">Amount</div>
                <div className="font-mono font-semibold">{formatMoney(selectedHub.amount)}</div>
              </div>
              <div>
                <div className="text-indigo-200/70">Risk Score</div>
                <div
                  className={`font-mono font-bold ${
                    selectedHub.riskLevel === 'High Risk'
                      ? 'text-rose-400'
                      : selectedHub.riskLevel === 'Medium Risk'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {selectedHub.riskScore}/100
                </div>
              </div>
            </div>
            {onSelectTransaction && (
              <button
                type="button"
                onClick={() => onSelectTransaction(selectedHub)}
                className="mt-3 w-full rounded-lg bg-gradient-to-r from-indigo-500 to-cyan-500 px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-95"
              >
                Open Full Investigation
              </button>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (solid, no backdrop-filter) */}
      <div className="border-t border-white/10 bg-[#0b1330] px-4 py-2.5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-200 hover:text-white"
          >
            {dockExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            Corridor Controls
          </button>

          {dockExpanded && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[#14204a] p-0.5">
                {(['all', 'flagged', 'cleared'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                      filter === key
                        ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white'
                        : 'text-indigo-200 hover:text-white'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/30 bg-[#14204a] px-2.5 py-1 text-[11px] font-medium text-indigo-100 hover:bg-[#1e2d66]"
              >
                {autoRotate ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {autoRotate ? 'Pause Spin' : 'Orbit'}
              </button>
              <button
                type="button"
                onClick={() => resetCameraRef.current?.()}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/30 bg-[#14204a] px-2.5 py-1 text-[11px] font-medium text-indigo-100 hover:bg-[#1e2d66]"
              >
                <RotateCcw className="h-3 w-3" />
                Reset View
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
