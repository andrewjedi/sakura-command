import * as THREE from 'three';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
}

interface Projectile {
  active: boolean;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  speed: number;
  kind: 'bullet' | 'rocket' | 'shell' | 'heavy_shell';
  smokeTimer: number;
  onHit?: () => void;
}

interface LightningBolt {
  lines: THREE.Line[];
  age: number;
  life: number;
}

interface OrderPing {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

const MAX_PARTICLES = 420;
const MAX_PROJECTILES = 96;

export class EffectsManager {
  public readonly group = new THREE.Group();

  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;

  private projectiles: Projectile[] = [];
  private projectileMesh: THREE.InstancedMesh;

  private bolts: LightningBolt[] = [];
  private pings: OrderPing[] = [];

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  private boltMatMain = new THREE.LineBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 1 });
  private boltMatGlow = new THREE.LineBasicMaterial({ color: 0x38a2ff, transparent: true, opacity: 0.9 });
  private pingGeo = new THREE.RingGeometry(0.4, 0.72, 20);

  constructor() {
    // 1. Pooled Particles (single InstancedMesh draw call!)
    const pGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        sizeStart: 1,
        sizeEnd: 0,
        r: 1,
        g: 1,
        b: 1,
        gravity: 0,
      });
      this.particleMesh.setMatrixAt(i, this.zeroMat);
      this.particleMesh.setColorAt(i, this.tmpColor.setRGB(1, 1, 1));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.particleMesh);

    // 2. Pooled Projectiles (single InstancedMesh draw call!)
    const projGeo = new THREE.BoxGeometry(0.18, 0.18, 0.95);
    const projMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.projectileMesh = new THREE.InstancedMesh(projGeo, projMat, MAX_PROJECTILES);
    this.projectileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.projectileMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        speed: 30,
        kind: 'bullet',
        smokeTimer: 0,
      });
      this.projectileMesh.setMatrixAt(i, this.zeroMat);
      this.projectileMesh.setColorAt(i, this.tmpColor.setRGB(1, 0.9, 0.4));
    }
    this.projectileMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.projectileMesh);
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    r: number,
    g: number,
    b: number,
    gravity = 0
  ) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
  }

  public spawnMuzzleFlash(x: number, y: number, z: number, scale = 1) {
    for (let i = 0; i < 4; i++) {
      this.emitParticle(
        x + (Math.random() - 0.5) * 0.2,
        y + (Math.random() - 0.5) * 0.2,
        z + (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 2.5,
        0.5 + Math.random() * 1.2,
        (Math.random() - 0.5) * 2.5,
        0.13 + Math.random() * 0.06,
        0.42 * scale,
        0.04,
        1.0,
        0.84,
        0.28,
        0
      );
    }
  }

  public spawnDust(x: number, z: number, count = 8, spread = 1.4) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 2.4;
      this.emitParticle(
        x + (Math.random() - 0.5) * spread,
        0.25 + Math.random() * 0.3,
        z + (Math.random() - 0.5) * spread,
        Math.cos(a) * spd,
        1.1 + Math.random() * 1.4,
        Math.sin(a) * spd,
        0.45 + Math.random() * 0.35,
        0.45,
        1.15,
        0.64,
        0.59,
        0.46,
        -0.8
      );
    }
  }

  public spawnOreSpark(x: number, y: number, z: number) {
    for (let i = 0; i < 4; i++) {
      this.emitParticle(
        x + (Math.random() - 0.5) * 0.7,
        y,
        z + (Math.random() - 0.5) * 0.7,
        (Math.random() - 0.5) * 3.0,
        2.0 + Math.random() * 2.2,
        (Math.random() - 0.5) * 3.0,
        0.36,
        0.22,
        0.03,
        1.0,
        0.82,
        0.18,
        -8.5
      );
    }
  }

  public spawnExplosion(x: number, y: number, z: number, scale = 1.0) {
    // Classic Red Alert bright orange fireball + rising black smoke!
    const fireCount = Math.round(10 * scale);
    for (let i = 0; i < fireCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.2 + Math.random() * 4.2) * scale;
      const hot = Math.random() > 0.35;
      this.emitParticle(
        x + (Math.random() - 0.5) * 0.6 * scale,
        y + 0.3,
        z + (Math.random() - 0.5) * 0.6 * scale,
        Math.cos(a) * spd,
        1.8 + Math.random() * 3.6 * scale,
        Math.sin(a) * spd,
        0.34 + Math.random() * 0.22,
        0.85 * scale,
        0.15,
        1.0,
        hot ? 0.62 : 0.28,
        hot ? 0.14 : 0.04,
        -3.5
      );
    }
    const smokeCount = Math.round(8 * scale);
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.5 + Math.random() * 2.0) * scale;
      const gray = 0.16 + Math.random() * 0.15;
      this.emitParticle(
        x + (Math.random() - 0.5) * 0.8 * scale,
        y + 0.5,
        z + (Math.random() - 0.5) * 0.8 * scale,
        Math.cos(a) * spd,
        2.0 + Math.random() * 2.4,
        Math.sin(a) * spd,
        0.7 + Math.random() * 0.45,
        0.65 * scale,
        1.65 * scale,
        gray,
        gray,
        gray,
        0.6
      );
    }
  }

  public spawnProjectile(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    kind: 'bullet' | 'rocket' | 'shell' | 'heavy_shell',
    onHit?: () => void
  ) {
    let slot: Projectile | null = null;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      if (!this.projectiles[i].active) {
        slot = this.projectiles[i];
        break;
      }
    }
    if (!slot) {
      if (onHit) onHit();
      return;
    }
    slot.active = true;
    slot.x = sx;
    slot.y = sy;
    slot.z = sz;
    slot.tx = tx;
    slot.ty = ty;
    slot.tz = tz;
    slot.kind = kind;
    slot.smokeTimer = 0;
    slot.speed = kind === 'bullet' ? 42 : kind === 'rocket' ? 22 : kind === 'heavy_shell' ? 30 : 33;
    slot.onHit = onHit;
  }

  public spawnTeslaBolt(start: THREE.Vector3, end: THREE.Vector3) {
    const lines: THREE.Line[] = [];

    const makeJagged = (a: THREE.Vector3, b: THREE.Vector3, segments: number, jitter: number, mat: THREE.LineBasicMaterial) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        if (i > 0 && i < segments) {
          p.x += (Math.random() - 0.5) * jitter;
          p.y += (Math.random() - 0.5) * jitter * 0.75 + Math.sin(t * Math.PI) * 0.8;
          p.z += (Math.random() - 0.5) * jitter;
        }
        pts.push(p);
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, mat);
      this.group.add(line);
      lines.push(line);
      return pts;
    };

    // Main bright arc + double electric aura + crackling side forks (iconic RA95 Tesla!)
    const mainPts = makeJagged(start, end, 11, 1.35, this.boltMatMain);
    makeJagged(start, end, 9, 1.9, this.boltMatGlow);
    if (mainPts.length > 5) {
      const mid = mainPts[Math.floor(mainPts.length * 0.45)];
      const forkEnd = end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0.3, (Math.random() - 0.5) * 3));
      makeJagged(mid, forkEnd, 5, 1.2, this.boltMatGlow);
    }

    // Electric blue sparks at impact
    for (let i = 0; i < 8; i++) {
      this.emitParticle(
        end.x,
        end.y + 0.5,
        end.z,
        (Math.random() - 0.5) * 6,
        1.5 + Math.random() * 3.5,
        (Math.random() - 0.5) * 6,
        0.28,
        0.32,
        0.04,
        0.55,
        0.92,
        1.0,
        -6
      );
    }

    this.bolts.push({ lines, age: 0, life: 0.24 });
  }

  public spawnOrderPing(x: number, z: number, isAttack = false) {
    const mat = new THREE.MeshBasicMaterial({
      color: isAttack ? 0xff4238 : 0x4dff6b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const mesh = new THREE.Mesh(this.pingGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.14, z);
    this.group.add(mesh);
    this.pings.push({ mesh, age: 0, life: 0.45 });
  }

  public update(dt: number) {
    // 1. Update particles
    let pDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      pDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.particleMesh.setMatrixAt(i, this.zeroMat);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.age / p.life;
      const s = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      this.dummy.position.set(p.x, Math.max(0.05, p.y), p.z);
      this.dummy.rotation.set(t * 2.5, t * 1.8, 0);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setRGB(p.r, p.g, p.b);
      this.particleMesh.setColorAt(i, this.tmpColor);
    }
    if (pDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // 2. Update projectiles
    let projDirty = false;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) continue;
      projDirty = true;
      const dx = pr.tx - pr.x;
      const dy = pr.ty - pr.y;
      const dz = pr.tz - pr.z;
      const dist = Math.hypot(dx, dy, dz);
      const step = pr.speed * dt;

      if (dist <= step + 0.25) {
        pr.active = false;
        this.projectileMesh.setMatrixAt(i, this.zeroMat);
        if (pr.kind === 'shell' || pr.kind === 'heavy_shell' || pr.kind === 'rocket') {
          this.spawnExplosion(pr.tx, pr.ty, pr.tz, pr.kind === 'heavy_shell' ? 0.85 : 0.55);
        } else {
          this.spawnMuzzleFlash(pr.tx, pr.ty, pr.tz, 0.45);
        }
        if (pr.onHit) pr.onHit();
        continue;
      }

      const inv = 1 / dist;
      pr.x += dx * inv * step;
      pr.y += dy * inv * step;
      pr.z += dz * inv * step;

      if (pr.kind === 'rocket') {
        pr.smokeTimer += dt;
        if (pr.smokeTimer > 0.028) {
          pr.smokeTimer = 0;
          this.emitParticle(pr.x, pr.y, pr.z, 0, 0.4, 0, 0.32, 0.28, 0.65, 0.82, 0.82, 0.8, 0);
        }
      }

      this.dummy.position.set(pr.x, pr.y, pr.z);
      this.dummy.lookAt(pr.tx, pr.ty, pr.tz);
      if (pr.kind === 'bullet') {
        this.dummy.scale.set(0.55, 0.55, 1.3);
        this.tmpColor.setRGB(1.0, 0.92, 0.42);
      } else if (pr.kind === 'rocket') {
        this.dummy.scale.set(1.1, 1.1, 1.45);
        this.tmpColor.setRGB(1.0, 0.62, 0.16);
      } else {
        this.dummy.scale.set(1.25, 1.25, 1.5);
        this.tmpColor.setRGB(1.0, 0.78, 0.24);
      }
      this.dummy.updateMatrix();
      this.projectileMesh.setMatrixAt(i, this.dummy.matrix);
      this.projectileMesh.setColorAt(i, this.tmpColor);
    }
    if (projDirty) {
      this.projectileMesh.instanceMatrix.needsUpdate = true;
      if (this.projectileMesh.instanceColor) this.projectileMesh.instanceColor.needsUpdate = true;
    }

    // 3. Update Tesla lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      if (b.age >= b.life) {
        for (const l of b.lines) {
          this.group.remove(l);
          l.geometry.dispose();
        }
        this.bolts.splice(i, 1);
      }
    }

    // 4. Update move/attack pings
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const ping = this.pings[i];
      ping.age += dt;
      if (ping.age >= ping.life) {
        this.group.remove(ping.mesh);
        (ping.mesh.material as THREE.Material).dispose();
        this.pings.splice(i, 1);
      } else {
        const t = ping.age / ping.life;
        const s = 0.6 + t * 2.2;
        ping.mesh.scale.set(s, s, 1);
        (ping.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
    }
  }
}
