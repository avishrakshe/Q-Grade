"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import type { Grade } from "@q-grade/core";
import { BAND_COLOR_DARK as BAND_COLOR, band, compactUsd } from "@/lib/format";

export interface SpherePoint {
  mint: string;
  label: string;
  grade: Grade;
  valueUsd: number | null;
}

// rated grades run pole to pole; NR assets orbit as an outer halo ("unresolved")
const RINGS: Grade[] = ["AAA", "AA", "A", "BBB", "BB", "B", "C", "D"];
const R = 1;
const latOf = (g: Grade) => {
  const i = RINGS.indexOf(g);
  return ((75 - (150 * i) / (RINGS.length - 1)) * Math.PI) / 180;
};
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

const VERT = /* glsl */ `
  attribute float size; attribute vec3 color;
  uniform float uScale; uniform float uHover; attribute float idx;
  varying vec3 vColor; varying float vFade; varying float vHot;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vColor = color;
    // points on the far side of the sphere fade back
    vFade = clamp(0.25 + 0.75 * smoothstep(-1.2, 0.6, (modelMatrix * vec4(position,1.0)).z), 0.0, 1.0);
    vHot = abs(idx - uHover) < 0.5 ? 1.0 : 0.0;
    gl_PointSize = size * (1.0 + vHot * 0.8) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */ `
  varying vec3 vColor; varying float vFade; varying float vHot;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.30, 0.22, d);
    float halo = smoothstep(0.5, 0.1, d) * 0.3;
    float a = (core + halo) * vFade;
    if (a < 0.02) discard;
    vec3 c = mix(vColor, vec3(0.95, 0.91, 0.85), vHot * 0.35 + core * 0.15);
    gl_FragColor = vec4(c, a);
  }`;
const SHELL_FRAG = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
    gl_FragColor = vec4(1.0, 0.42, 0.17, f * 0.35);
  }`;
const SHELL_VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * normal; vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;

export function ExposureSphere({ points, className = "" }: { points: SpherePoint[]; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const router = useRouter();
  const [hover, setHover] = useState<{ p: SpherePoint; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 0.6, 4.7);
    camera.lookAt(0, 0, 0);
    const globe = new THREE.Group();
    globe.rotation.z = -0.12;
    scene.add(globe);

    // latitude rings, one per grade, in the grade's colour
    for (const g of RINGS) {
      const lat = latOf(g);
      const pts = Array.from({ length: 129 }, (_, i) => {
        const t = (i / 128) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(t) * Math.cos(lat) * R, Math.sin(lat) * R, Math.sin(t) * Math.cos(lat) * R);
      });
      const ring = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: BAND_COLOR[band(g)], transparent: true, opacity: 0.28 }),
      );
      globe.add(ring);
    }
    // meridians in bone
    for (let k = 0; k < 12; k++) {
      const lon = (k / 12) * Math.PI * 2;
      const pts = Array.from({ length: 65 }, (_, i) => {
        const lat = -Math.PI / 2 + (i / 64) * Math.PI;
        return new THREE.Vector3(Math.cos(lon) * Math.cos(lat) * R, Math.sin(lat) * R, Math.sin(lon) * Math.cos(lat) * R);
      });
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf1e9da, transparent: true, opacity: 0.05 })));
    }
    // NR halo
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.002, 4, 160), new THREE.MeshBasicMaterial({ color: BAND_COLOR.nr, transparent: true, opacity: 0.35 }));
    halo.rotation.x = Math.PI / 2;
    globe.add(halo);
    // sodium fresnel atmosphere
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.02, 64, 64),
      new THREE.ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false, side: THREE.FrontSide }),
    );
    globe.add(shell);

    // asset points
    const n = points.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const idx = new Float32Array(n);
    const tmp = new THREE.Color();
    points.forEach((p, i) => {
      const lon = hash(p.mint) * Math.PI * 2;
      let x: number, y: number, z: number;
      if (p.grade === "NR") {
        const r = 1.32 + (hash(p.mint + "r") - 0.5) * 0.06;
        x = Math.cos(lon) * r;
        y = (hash(p.mint + "y") - 0.5) * 0.06;
        z = Math.sin(lon) * r;
      } else {
        const lat = latOf(p.grade) + (hash(p.mint + "j") - 0.5) * 0.07;
        const r = R * 1.005;
        x = Math.cos(lon) * Math.cos(lat) * r;
        y = Math.sin(lat) * r;
        z = Math.sin(lon) * Math.cos(lat) * r;
      }
      pos.set([x, y, z], i * 3);
      tmp.set(BAND_COLOR[band(p.grade)]);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
      const v = Math.max(1, p.valueUsd ?? 1);
      size[i] = 5 + Math.max(0, Math.log10(v) - 4) * 3.2; // ≈ $10k → 5px … $10B → 24px (at the default view)
      idx[i] = i;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("idx", new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 1 }, uHover: { value: -1 } },
      transparent: true,
      depthWrite: false,
    });
    const cloud = new THREE.Points(geo, mat);
    globe.add(cloud);

    // sizing
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // gl_PointSize = size * uScale / depth; camera sits ~4.1 from the centre, so this keeps `size` ≈ CSS px at 640px tall
      mat.uniforms.uScale!.value = 4.7 * renderer.getPixelRatio() * (h / 640);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // drag to spin (with inertia), hover to inspect, click to open
    let vel = reduce ? 0 : 0.0018;
    const base = vel;
    let dragging = false;
    let lastX = 0;
    let moved = 0;
    const ray = new THREE.Raycaster();
    ray.params.Points = { threshold: 0.045 };
    const ndc = new THREE.Vector2();
    let hovered = -1;

    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(cloud).sort((a, b) => a.distanceToRay! - b.distanceToRay!)[0];
      hovered = hit?.index ?? -1;
      mat.uniforms.uHover!.value = hovered;
      setHover(hovered >= 0 ? { p: points[hovered]!, x: e.clientX - r.left, y: e.clientY - r.top } : null);
      renderer.domElement.style.cursor = dragging ? "grabbing" : hovered >= 0 ? "pointer" : "grab";
    };
    const down = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        moved += Math.abs(dx);
        globe.rotation.y += dx * 0.006;
        vel = dx * 0.0006;
      }
      pick(e);
    };
    const up = () => {
      if (dragging && moved < 4 && hovered >= 0) router.push(`/asset/${points[hovered]!.mint}`);
      dragging = false;
    };
    const leave = () => {
      hovered = -1;
      mat.uniforms.uHover!.value = -1;
      setHover(null);
    };
    const c = renderer.domElement;
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointerleave", leave);

    // grade labels track the right-hand edge of each ring
    const v = new THREE.Vector3();
    let raf = 0;
    const tick = () => {
      if (!dragging) {
        globe.rotation.y += vel;
        vel += (base - vel) * 0.02;
      }
      halo.rotation.z += reduce ? 0 : 0.0006;
      renderer.render(scene, camera);
      const w = el.clientWidth;
      const h = el.clientHeight;
      RINGS.forEach((g, i) => {
        const lab = labelRefs.current[i];
        if (!lab) return;
        const lat = latOf(g);
        v.set(Math.cos(lat) * R * 1.04, Math.sin(lat) * R, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), globe.rotation.z).project(camera);
        lab.style.transform = `translate(${((v.x + 1) / 2) * w + 10}px, ${((1 - v.y) / 2) * h - 8}px)`;
      });
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointerleave", leave);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mt = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
        else mt?.dispose();
      });
      renderer.dispose();
      c.remove();
    };
  }, [points, router]);

  return (
    <div ref={wrap} className={`relative select-none ${className}`} role="img" aria-label={`${points.length} rated assets placed by grade, AAA at the top, D at the bottom, unresolved on the outer ring`}>
      {RINGS.map((g, i) => (
        <div
          key={g}
          ref={(d) => {
            labelRefs.current[i] = d;
          }}
          className="pointer-events-none absolute left-0 top-0 font-mono text-[10px] tracking-widest"
          style={{ color: BAND_COLOR[band(g)] }}
        >
          {g}
        </div>
      ))}
      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-widest text-[#9b9082]">
        OUTER RING · NOT RESOLVED
      </div>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-white/10 bg-[#2a1f18]/95 px-3 py-2 text-xs text-cream shadow-xl backdrop-blur"
          style={{ left: hover.x + 14, top: hover.y + 14 }}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold" style={{ color: BAND_COLOR[band(hover.p.grade)] }}>
              {hover.p.grade}
            </span>
            <span className="font-medium text-cream">{hover.p.label}</span>
          </div>
          <div className="mt-0.5 text-[#b7a895]">exposed {compactUsd(hover.p.valueUsd)} · click to open</div>
        </div>
      )}
    </div>
  );
}
