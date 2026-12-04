import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildF1CarModel } from './f1Car3d';

import { F1CarPlaceholder, type F1CarPreviewProps } from './F1CarPlaceholder';

export default function F1CarPreview({
  liveryIndex,
  width = 140,
  shielded = false,
  nitro = false,
  frozen = false,
  className = '',
}: F1CarPreviewProps) {
  const [unavailable, setUnavailable] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fxRef = useRef({ shielded, nitro, frozen });
  fxRef.current = { shielded, nitro, frozen };

  const height = Math.round(width * 0.58);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    el.innerHTML = '';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(4.5, 2.35, 5.4);
    camera.lookAt(0, 0.75, 0.15);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setUnavailable(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    el.appendChild(renderer.domElement);

    // Studio Grand Prix Lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
    keyLight.position.set(6, 10, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-7, 4, -6);
    scene.add(rimLight);

    const car = buildF1CarModel(liveryIndex, false);
    car.root.rotation.y = 0.18;
    scene.add(car.root);

    let rafId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const now = clock.elapsedTime;
      const { shielded: isShield, nitro: isNitro, frozen: isFrozen } = fxRef.current;

      // Gentle 3D showcase sway + spinning wheels
      car.root.rotation.y = 0.22 + Math.sin(now * 0.75) * 0.26;
      car.bodyPivot.position.y = Math.sin(now * 3.2) * 0.025;

      const wheelSpeed = isFrozen ? 0 : isNitro ? 18 : 6.5;
      car.wheels.forEach((w) => {
        w.rotation.x += dt * wheelSpeed;
      });

      car.shieldMesh.visible = isShield;
      if (isShield) {
        car.shieldMesh.rotation.y += dt * 1.1;
      }

      car.nitroGroup.visible = isNitro;
      if (isNitro) {
        car.nitroGroup.scale.set(1, 1, 0.85 + Math.random() * 0.5);
      }

      car.freezeMesh.visible = isFrozen;
      if (isFrozen) {
        car.freezeMesh.rotation.y += dt * 0.7;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) material.map?.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [liveryIndex, width, height]);

  if (unavailable) return <F1CarPlaceholder liveryIndex={liveryIndex} width={width} className={className} />;

  return (
    <div
      ref={containerRef}
      style={{ width, height }}
      className={`inline-flex items-center justify-center ${className}`}
      aria-label={`3D F1 Car Livery ${liveryIndex + 1}`}
    />
  );
}
