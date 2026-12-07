"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

type Props = {
  className?: string;
  background?: string;
};

/** Lightweight Three.js canvas for optional 3D educational scenes. */
export default function Programmatic3DScene({
  className,
  background = "#101f38"
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(background);
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
    camera.position.set(0, 0, 6);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: element, antialias: true, alpha: false });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(element.clientWidth || 640, element.clientHeight || 360, false);

    const geometry = new THREE.IcosahedronGeometry(1.35, 1);
    const material = new THREE.MeshStandardMaterial({
      color: "#78a9ff",
      roughness: 0.36,
      metalness: 0.12,
      flatShading: true
    });
    const model = new THREE.Mesh(geometry, material);
    scene.add(model);
    scene.add(new THREE.AmbientLight("#ffffff", 1.8));
    const keyLight = new THREE.DirectionalLight("#ffffff", 3);
    keyLight.position.set(3, 4, 5);
    scene.add(keyLight);

    let frame = 0;
    let animation = 0;
    const draw = () => {
      model.rotation.y = frame * 0.006;
      model.rotation.x = Math.sin(frame * 0.004) * 0.18;
      renderer.render(scene, camera);
      frame += 1;
      animation = requestAnimationFrame(draw);
    };
    draw();

    const resize = () => {
      const width = element.clientWidth || 640;
      const height = element.clientHeight || 360;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    return () => {
      cancelAnimationFrame(animation);
      observer.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, [background]);

  return <canvas ref={canvas} className={className} style={{ display: "block", width: "100%", aspectRatio: "16 / 9" }} />;
}
