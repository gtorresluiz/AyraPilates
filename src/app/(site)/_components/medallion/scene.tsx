'use client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'

/**
 * The medallion: a thick disc of matte cream material (plaster, unglazed
 * ceramic) with the approved logo in low relief, in a dark matte ink, lit by a
 * warm grazing light (design-direction: objeto 3D). Geometry comes from the approved SVG.
 */

const CREAM = '#f7f2e7'
// The mark itself (letters and ring) in a dark matte finish, like inlaid ink.
const INK = '#2a2520'
const HALF = 540 // the emblem SVG is 1080 x 1080
const DISC_DEPTH = 0.16
const RELIEF = 12 // in SVG units

function noiseTexture(): THREE.DataTexture {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const v = 110 + Math.floor(Math.random() * 40)
    data.set([v, v, v, 255], i * 4)
  }
  const t = new THREE.DataTexture(data, size, size)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 6)
  t.needsUpdate = true
  return t
}

function useLogoGeometry(svg: string) {
  return useMemo(() => {
    const data = new SVGLoader().parse(svg)
    const shapes: THREE.Shape[] = []
    for (const p of data.paths) {
      const fill = (p.userData as { style?: { fill?: string } } | undefined)?.style?.fill
      if (!fill || fill === 'none') continue // the ring is a stroked circle: built as a torus
      shapes.push(...p.toShapes())
    }
    const g = new THREE.ExtrudeGeometry(shapes, {
      depth: RELIEF,
      bevelEnabled: true,
      bevelThickness: 2.5,
      bevelSize: 1.4,
      bevelSegments: 2,
      curveSegments: 8,
    })
    // SVG y points down. Flip Y *and* Z (determinant stays positive, so the
    // triangle winding and the front faces survive), then lift the relief so
    // it stands on the disc face (z from 0 to RELIEF).
    g.translate(-HALF, -HALF, 0)
    g.scale(1 / HALF, -1 / HALF, -1 / HALF)
    g.translate(0, 0, RELIEF / HALF)
    return g
  }, [svg])
}

function Medallion({ svg, still }: { svg: string; still: boolean }) {
  const group = useRef<THREE.Group>(null)
  const letters = useLogoGeometry(svg)
  const bump = useMemo(() => noiseTexture(), [])
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: CREAM,
        roughness: 0.92,
        metalness: 0,
        bumpMap: bump,
        bumpScale: 0.35,
      }),
    [bump],
  )
  const ink = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: INK,
        roughness: 0.78,
        metalness: 0,
        bumpMap: bump,
        bumpScale: 0.15,
      }),
    [bump],
  )
  const drag = useRef({ x: 0, v: 0, active: false, last: 0 })
  const { gl, invalidate } = useThree()

  useEffect(() => {
    const el = gl.domElement
    const d = drag.current
    const down = (e: PointerEvent) => {
      d.active = true
      d.last = e.clientX
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!d.active) return
      d.x = THREE.MathUtils.clamp(d.x + (e.clientX - d.last) * 0.008, -0.9, 0.9)
      d.last = e.clientX
      invalidate()
    }
    const up = () => {
      // Reduced motion: it stays where it was left (no spring back, no inertia).
      d.active = false
      invalidate()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
  }, [gl, invalidate, still])

  useEffect(
    () => () => {
      letters.dispose()
      material.dispose()
      ink.dispose()
      bump.dispose()
    },
    [letters, material, ink, bump],
  )

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const d = drag.current
    if (!d.active && !still) {
      // Critically damped return to rest: the reformer carriage, no overshoot.
      const k = 140
      const c = 2 * Math.sqrt(k)
      d.v += (-k * d.x - c * d.v) * Math.min(delta, 0.05)
      d.x += d.v * Math.min(delta, 0.05)
    }
    const breathe = still
      ? -0.21
      : Math.sin((state.clock.elapsedTime * Math.PI * 2) / 6) * THREE.MathUtils.degToRad(12)
    g.rotation.y = breathe + d.x
    g.rotation.x = -0.06
  })

  return (
    <group ref={group}>
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 0, -DISC_DEPTH / 2]}
        receiveShadow
        castShadow
        material={material}
      >
        <cylinderGeometry args={[1.04, 1.04, DISC_DEPTH, 160, 1]} />
      </mesh>
      <mesh position={[0, 0, 0]} receiveShadow castShadow material={ink}>
        <torusGeometry args={[522.31 / HALF, 0.011, 12, 220]} />
      </mesh>
      <mesh geometry={letters} receiveShadow castShadow material={ink} />
    </group>
  )
}

export default function MedallionScene({ onReady }: { onReady?: () => void }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [visible, setVisible] = useState(true)
  const host = useRef<HTMLDivElement>(null)
  const still =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    let alive = true
    fetch('/brand/ayra-logo-circle.svg')
      .then((r) => r.text())
      .then((t) => alive && setSvg(t))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  // Pause rendering off screen and in hidden tabs.
  useEffect(() => {
    const el = host.current
    if (!el) return
    const io = new IntersectionObserver(([e]) =>
      setVisible(Boolean(e?.isIntersecting) && !document.hidden),
    )
    io.observe(el)
    const onVis = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  return (
    <div
      ref={host}
      className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing"
      aria-hidden="true"
    >
      {svg ? (
        <Canvas
          shadows="variance"
          dpr={[1, 1.75]}
          frameloop={still || !visible ? 'demand' : 'always'}
          camera={{ position: [0, 0, 4.7], fov: 32 }}
          flat
          gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false }}
          onCreated={() => onReady?.()}
        >
          <ambientLight intensity={1.3} color="#fff8ee" />
          <directionalLight
            position={[-2.6, 2.2, 1.7]}
            intensity={1.7}
            color="#ffeed6"
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
            shadow-radius={14}
            shadow-blurSamples={16}
            shadow-normalBias={0.01}
          />
          <directionalLight position={[2.4, -1.2, 2.2]} intensity={0.4} color="#dde6ee" />
          <Medallion svg={svg} still={still} />
          {/* Soft cast shadow behind the disc: it floats a hand's width off the wall. */}
          <mesh position={[0, 0, -0.14]} receiveShadow>
            <planeGeometry args={[8, 8]} />
            <shadowMaterial opacity={0.1} />
          </mesh>
        </Canvas>
      ) : null}
    </div>
  )
}
