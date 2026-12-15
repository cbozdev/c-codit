import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float, RoundedBox } from '@react-three/drei';
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { Group, Mesh } from 'three';

/*
 * Homepage hero scene: a phone receiving a verification code, a wallet card,
 * coins and a globe. Built from primitives (no downloaded models or HDRs).
 * Screen content is drawn into 2D canvases and used as textures, so it stays
 * sharp and moves with the 3D objects. The whole rig leans towards the pointer.
 */

const CODES = [
  { app: 'WhatsApp', number: '+1 (628) 555-0143', code: '482 913' },
  { app: 'Telegram', number: '+44 7700 900418',   code: '61207' },
  { app: 'Google',   number: '+1 (415) 555-0172', code: '730 584' },
];

const SANS = '"Instrument Sans", system-ui, sans-serif';
const DISPLAY = '"Bricolage Grotesque", "Instrument Sans", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A canvas texture that redraws whenever `draw` changes, and once more after web fonts load. */
function useDrawnTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }, [w, h]);
  const texture = useMemo(() => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [canvas]);
  useEffect(() => {
    const paint = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      draw(ctx);
      texture.needsUpdate = true;
    };
    paint();
    document.fonts?.ready.then(paint);
  }, [canvas, texture, draw, w, h]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Phone() {
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      if (!done) setDone(true);
      else { setDone(false); setI((n) => (n + 1) % CODES.length); }
    }, done ? 2600 : 1600);
    return () => clearTimeout(t);
  }, [done]);

  const c = CODES[i];
  const draw = useMemo(() => (ctx: CanvasRenderingContext2D) => {
    const W = 600, H = 1280;
    rr(ctx, 0, 0, W, H, 70, '#ffffff');
    // status bar
    ctx.fillStyle = '#08090d';
    ctx.font = `600 30px ${SANS}`;
    ctx.fillText('9:41', 56, 84);
    rr(ctx, W / 2 - 80, 50, 160, 44, 22, '#08090d');
    // app header
    rr(ctx, 48, 160, 72, 72, 22, '#5f37f5');
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 40px ${DISPLAY}`;
    ctx.fillText('C', 70, 210);
    ctx.fillStyle = '#08090d';
    ctx.font = `700 38px ${DISPLAY}`;
    ctx.fillText('Your number', 140, 210);
    // number block
    ctx.fillStyle = '#636b80';
    ctx.font = `600 28px ${SANS}`;
    ctx.fillText(`${c.app} verification`, 48, 320);
    ctx.fillStyle = '#08090d';
    ctx.font = `700 44px ${SANS}`;
    ctx.fillText(c.number, 48, 378);
    // code panel
    rr(ctx, 48, 440, W - 96, 300, 40, done ? '#cdff57' : '#e9ecf3');
    ctx.fillStyle = '#2c3240';
    ctx.font = `600 28px ${SANS}`;
    ctx.fillText(done ? 'Code received' : 'Waiting for SMS', 88, 512);
    ctx.fillStyle = '#08090d';
    ctx.font = `700 92px ${MONO}`;
    ctx.fillText(done ? c.code : '··· ···', 84, 652);
    // button
    rr(ctx, 48, 790, W - 96, 110, 55, done ? '#5f37f5' : '#d3c9ff');
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 34px ${SANS}`;
    const label = done ? 'Copy code' : 'Listening…';
    ctx.fillText(label, W / 2 - ctx.measureText(label).width / 2, 858);
    // recent list
    ctx.fillStyle = '#8a92a6';
    ctx.font = `600 26px ${SANS}`;
    ctx.fillText('Earlier today', 48, 990);
    [['Telegram', '$0.42'], ['Google', '$0.38']].forEach(([app, price], k) => {
      const y = 1030 + k * 100;
      rr(ctx, 48, y, W - 96, 80, 24, '#f6f7fb');
      ctx.fillStyle = '#08090d';
      ctx.font = `600 28px ${SANS}`;
      ctx.fillText(app, 80, y + 50);
      ctx.fillText(price, W - 80 - ctx.measureText(price).width, y + 50);
    });
  }, [c, done]);
  const screen = useDrawnTexture(600, 1280, draw);

  return (
    <group rotation={[0.06, -0.3, 0.03]}>
      <RoundedBox args={[1.7, 3.4, 0.18]} radius={0.22} smoothness={6}>
        <meshStandardMaterial color="#232533" roughness={0.4} metalness={0.15} />
      </RoundedBox>
      <mesh position={[0, 0, 0.092]}>
        <planeGeometry args={[1.52, 3.22]} />
        <meshBasicMaterial map={screen} toneMapped={false} transparent />
      </mesh>
    </group>
  );
}

function WalletCard() {
  const draw = useMemo(() => (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `700 30px ${SANS}`;
    ctx.fillText('WALLET BALANCE', 48, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 104px ${DISPLAY}`;
    ctx.fillText('$126.45', 44, 196);
    let x = 48;
    ['Numbers', 'Proxies', 'Airtime'].forEach((t) => {
      ctx.font = `700 28px ${SANS}`;
      const w = ctx.measureText(t).width + 44;
      rr(ctx, x, 248, w, 52, 26, 'rgba(255,255,255,0.2)');
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t, x + 22, 284);
      x += w + 14;
    });
    rr(ctx, 600, 56, 88, 64, 14, '#cdff57');
  }, []);
  const face = useDrawnTexture(740, 340, draw);
  return (
    <group position={[-1.95, -0.75, -0.2]} rotation={[0.12, 0.42, -0.1]}>
      <RoundedBox args={[2.2, 1.36, 0.08]} radius={0.12} smoothness={4}>
        <meshStandardMaterial color="#5f37f5" roughness={0.5} metalness={0.05} />
      </RoundedBox>
      <mesh position={[0, 0.06, 0.042]}>
        <planeGeometry args={[2.02, 0.93]} />
        <meshBasicMaterial map={face} toneMapped={false} transparent />
      </mesh>
    </group>
  );
}

function Coin({ position, color, speed = 1 }: { position: [number, number, number]; color: string; speed?: number }) {
  const ref = useRef<Mesh>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.z += dt * speed; });
  return (
    <Float speed={2} rotationIntensity={0.3} floatIntensity={0.8}>
      <mesh ref={ref} position={position} rotation={[Math.PI / 2.4, 0, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.08, 48]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0} />
      </mesh>
    </Float>
  );
}

function Globe() {
  const ref = useRef<Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.35; });
  return (
    <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.6}>
      <group ref={ref} position={[1.95, 0.95, -0.5]}>
        <mesh>
          <sphereGeometry args={[0.66, 48, 48]} />
          <meshStandardMaterial color="#4cc2ff" roughness={0.6} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[0.68, 2]} />
          <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.6} />
        </mesh>
      </group>
    </Float>
  );
}

/** Leans towards the pointer and shrinks the scene to fit narrow columns. */
function Rig({ children }: { children: React.ReactNode }) {
  const ref = useRef<Group>(null);
  const { viewport } = useThree();
  const scale = Math.min(1, viewport.width / 7.4, viewport.height / 4.8);
  useFrame(({ pointer }) => {
    if (!ref.current) return;
    ref.current.rotation.y += (pointer.x * 0.25 - ref.current.rotation.y) * 0.05;
    ref.current.rotation.x += (-pointer.y * 0.12 - ref.current.rotation.x) * 0.05;
  });
  return <group ref={ref} scale={scale}>{children}</group>;
}

export default function Hero3D() {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 7.2], fov: 38 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
    >
      <ambientLight intensity={1.5} />
      <directionalLight position={[3, 5, 6]} intensity={2.2} />
      <directionalLight position={[-4, -1, 4]} intensity={0.8} color="#d3c9ff" />
      <Rig>
        <Float speed={1.4} rotationIntensity={0.12} floatIntensity={0.5}>
          <Phone />
        </Float>
        <Float speed={1.8} rotationIntensity={0.2} floatIntensity={0.7}>
          <WalletCard />
        </Float>
        <Globe />
        <Coin position={[1.45, -1.35, 0.5]} color="#bdf52c" speed={1.6} />
        <Coin position={[-1.35, 1.5, 0.2]} color="#ffa94d" speed={1.2} />
        <Coin position={[2.2, -0.35, -0.1]} color="#ff86b2" speed={2} />
      </Rig>
    </Canvas>
  );
}
