/**
 * D302 — a real smoke simulation for bong hits / exhales blown across a banner,
 * in plain WebGL2 (so it runs the same on every browser, phones included, and
 * inside the Newsletter GIF recorder).
 *
 * Technique: Jos Stam "Stable Fluids" on the GPU (semi-Lagrangian advection,
 * pressure projection with Jacobi iterations, vorticity confinement for the
 * curls and eddies), as popularised by Pavel Dobryakov's MIT WebGL fluid demo;
 * plus a smoke model on top of it:
 *  - dye has two channels: density (how much smoke) and heat (how fresh it is).
 *    Heat makes it float (rise), cools faster than the smoke fades, and drives
 *    the colour: fresh smoke = bright colour 1, old smoke = grey colour 2.
 *  - the source is a nozzle that wobbles inside the cone ("spread"), pushes
 *    hardest at the start of each puff and tapers off — that's what makes the
 *    billows roll over each other like a real exhale.
 *  - shading: the density gradient is used as a surface normal and lit from
 *    the top-left, with thick cores darker underneath (self-shadow), so the
 *    cloud reads as a 3-D volume rather than a flat smudge.
 *
 * Shares the GL context of the banner's smoke canvas (browsers allow ~16).
 */
import { hitPuffWindows, type GlParams, type SmokeLayer } from "@/lib/cms/banner-atmos-core";

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a;uniform vec2 tx;out vec2 vUv,vL,vR,vT,vB;
void main(){vUv=a*.5+.5;vL=vUv-vec2(tx.x,0.);vR=vUv+vec2(tx.x,0.);vT=vUv+vec2(0.,tx.y);vB=vUv-vec2(0.,tx.y);gl_Position=vec4(a,0.,1.);}`;

const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 vUv,vL,vR,vT,vB;out vec4 o;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
`;

const FS = {
  clear: `uniform sampler2D u;uniform float v;void main(){o=v*texture(u,vUv);}`,
  // A soft, slightly lumpy blob (real smoke never leaves a perfect circle).
  // mixm > 0: pull toward col (a nozzle holds a steady speed / concentration); 0: add (a push).
  splat: `uniform sampler2D u;uniform float ar;uniform vec4 col;uniform vec2 pt;uniform float r;uniform float seed;uniform float lump;uniform float mixm;
void main(){vec2 p=vUv-pt;p.x*=ar;float g=exp(-dot(p,p)/r);
float m=mix(1.,clamp(.2+1.5*fbm(p/sqrt(r)*1.3+seed),0.,1.6),lump);vec4 c=texture(u,vUv);
o=mixm>0.?mix(c,col,clamp(g*m*mixm,0.,1.)):c+col*g*m;}`,
  advect: `uniform sampler2D vel,src;uniform vec2 tx;uniform float dt;uniform vec4 dis;
void main(){vec2 c=vUv-dt*texture(vel,vUv).xy*tx;o=texture(src,c)/(1.+dis*dt);}`,
  curl: `uniform sampler2D v;void main(){float L=texture(v,vL).y,R=texture(v,vR).y,T=texture(v,vT).x,B=texture(v,vB).x;o=vec4(.5*(R-L-T+B),0.,0.,1.);}`,
  // Vorticity confinement (curls) + buoyancy (hot smoke floats, thick smoke sags) + a little turbulence.
  force: `uniform sampler2D v,cu,dye;uniform float cf,dt,buoy,wt,turb,t;
void main(){float L=texture(cu,vL).x,R=texture(cu,vR).x,T=texture(cu,vT).x,B=texture(cu,vB).x,C=texture(cu,vUv).x;
vec2 f=.5*vec2(abs(T)-abs(B),abs(R)-abs(L));f/=length(f)+1e-4;f*=cf*C;f.y*=-1.;
vec2 vel=texture(v,vUv).xy+f*dt;vec2 d=texture(dye,vUv).xy;
vel.y+=(min(d.y,1.5)*buoy-min(d.x,2.)*wt)*dt;
vec2 q=vUv*6.+vec2(t*.3,-t*.17);vel+=turb*dt*min(d.x,1.)*(vec2(fbm(q),fbm(q+5.3))-.5);
o=vec4(clamp(vel,-1200.,1200.),0.,1.);}`,
  div: `uniform sampler2D v;void main(){float L=texture(v,vL).x,R=texture(v,vR).x,T=texture(v,vT).y,B=texture(v,vB).y;o=vec4(.5*(R-L+T-B),0.,0.,1.);}`,
  jacobi: `uniform sampler2D p,dv;void main(){float L=texture(p,vL).x,R=texture(p,vR).x,T=texture(p,vT).x,B=texture(p,vB).x;o=vec4((L+R+B+T-texture(dv,vUv).x)*.25,0.,0.,1.);}`,
  grad: `uniform sampler2D p,v;void main(){float L=texture(p,vL).x,R=texture(p,vR).x,T=texture(p,vT).x,B=texture(p,vB).x;o=vec4(texture(v,vUv).xy-vec2(R-L,T-B),0.,1.);}`,
  // Lit, volumetric-looking smoke. Premultiplied alpha out.
  show: `uniform sampler2D dye;uniform vec3 c1,c2;uniform float amt,fade,rainbow,t,ar,lightK;
vec3 pal(float x){return .5+.5*cos(6.2831*(x+vec3(0.,.33,.67)));}
void main(){vec2 d=texture(dye,vUv).xy;
float l=texture(dye,vL).x,r=texture(dye,vR).x,b=texture(dye,vB).x,tp=texture(dye,vT).x;
float l2=texture(dye,vUv-2.5*(vR-vUv)).x,r2=texture(dye,vUv+2.5*(vR-vUv)).x,b2=texture(dye,vUv-2.5*(vT-vUv)).x,t2=texture(dye,vUv+2.5*(vT-vUv)).x;
float dd=d.x*d.x/(d.x+.12);float den=dd*(.82+.36*fbm(vec2(vUv.x*ar,vUv.y)*9.+vec2(t*.04,t*.03)));
vec3 nr=normalize(vec3((l-r)+.6*(l2-r2),(b-tp)+.6*(b2-t2),.18));
float lit=clamp(dot(nr,normalize(vec3(-.45,.65,.62))),0.,1.);
float thick=1.-exp(-den*1.6);
float a=(1.-exp(-den*(1.1+2.6*amt)))*fade;
float fresh=clamp(d.y/(d.x+.02),0.,1.);
vec3 base=mix(c2,c1,clamp(.25+.85*fresh,0.,1.));
if(rainbow>.5)base=mix(base,pal(fresh*.7+t*.06+den*.15),.85);
float sh=mix(1.,mix(.62,1.08,lit)*mix(1.,.8,thick*thick)+.1*(1.-thick),lightK);
o=vec4(base*sh*a,a);}`,
};

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Fbo = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };
type Dbl = { r: Fbo; w: Fbo; swap(): void };

/** Programs are built once per GL context and shared by every hit on that canvas. */
export class FluidKit {
  progs: Record<keyof typeof FS, Prog>;
  constructor(public gl: WebGL2RenderingContext) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "fluid shader");
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const mk = (src: string): Prog => {
      const p = gl.createProgram()!;
      gl.attachShader(p, vs);
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + src));
      gl.bindAttribLocation(p, 0, "a");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("fluid link");
      const u: Prog["u"] = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i += 1) {
        const name = gl.getActiveUniform(p, i)!.name;
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    this.progs = Object.fromEntries(Object.entries(FS).map(([k, v]) => [k, mk(v)])) as FluidKit["progs"];
  }

  /** Half-float render targets are needed (WebGL2 + EXT_color_buffer_float/half_float: nearly every phone). */
  static supported(gl: WebGL2RenderingContext): boolean {
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return false;
    const t = gl.createTexture();
    const f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, 4, 4, 0, gl.RG, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(f);
    gl.deleteTexture(t);
    return ok;
  }

  destroy() {
    for (const p of Object.values(this.progs)) this.gl.deleteProgram(p.p);
  }
}

/** Seeded wobble: a few slow sines — the nozzle drifting inside its cone. */
const wob = (t: number, s: number) => Math.sin(t * 2.1 + s) * 0.5 + Math.sin(t * 3.7 + s * 2.3) * 0.3 + Math.sin(t * 6.3 + s * 4.1) * 0.2;

export type FluidLook = {
  /** Sim + dye grid along the long side. */
  sim: number;
  dye: number;
  iters: number;
};
export const FLUID_LOOK: Record<"phone" | "desktop", FluidLook> = {
  phone: { sim: 96, dye: 288, iters: 14 },
  desktop: { sim: 144, dye: 480, iters: 22 },
};

/** Look constants (tuned by eye against real bong-hit footage; one place to tweak). */
export const FLUID_TUNE = {
  vel: 1, // jet speed multiplier
  drag: 0.3, // how fast the blown air slows
  turb: 1.6, // small-scale turbulence
  curl: 1.8, // vorticity confinement (eddies)
  buoy: 1, // heat → rise
  dens: 0.7, // smoke per second from the source
  alpha: 0.55, // opacity of thick smoke
  light: 0.8, // strength of the 3-D lighting
  vr: 3, // velocity source radius (the jet is wider than the smoke it carries)
  r: 1.5, // dye source radius
};

/** One hit's simulation (its own grids), drawn into the canvas it shares. */
export class FluidHit {
  private vel!: Dbl;
  private dye!: Dbl;
  private prs!: Dbl;
  private dv!: Fbo;
  private cu!: Fbo;
  private size = "";
  private seed = Math.random() * 100;
  private ptr: { x: number; y: number; dx: number; dy: number } | null = null;

  constructor(private kit: FluidKit) {}

  private fbo(w: number, h: number, ifmt: number, fmt: number): Fbo {
    const gl = this.kit.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, gl.HALF_FLOAT, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h };
  }
  private dbl(w: number, h: number, ifmt: number, fmt: number): Dbl {
    const d: Dbl = {
      r: this.fbo(w, h, ifmt, fmt),
      w: this.fbo(w, h, ifmt, fmt),
      swap() {
        const t = d.r;
        d.r = d.w;
        d.w = t;
      },
    };
    return d;
  }
  private free() {
    const gl = this.kit.gl;
    for (const f of [this.vel?.r, this.vel?.w, this.dye?.r, this.dye?.w, this.prs?.r, this.prs?.w, this.dv, this.cu]) {
      if (!f) continue;
      gl.deleteTexture(f.tex);
      gl.deleteFramebuffer(f.fb);
    }
  }

  private ensure(aspect: number, look: FluidLook) {
    const dims = (res: number) => (aspect >= 1 ? [res, Math.max(8, Math.round(res / aspect))] : [Math.max(8, Math.round(res * aspect)), res]);
    const [sw, sh] = dims(look.sim);
    const [dw, dh] = dims(look.dye);
    const key = `${sw}x${sh}/${dw}x${dh}`;
    if (key === this.size) return;
    this.free();
    const gl = this.kit.gl;
    this.vel = this.dbl(sw, sh, gl.RG16F, gl.RG);
    this.prs = this.dbl(sw, sh, gl.R16F, gl.RED);
    this.dv = this.fbo(sw, sh, gl.R16F, gl.RED);
    this.cu = this.fbo(sw, sh, gl.R16F, gl.RED);
    this.dye = this.dbl(dw, dh, gl.RG16F, gl.RG);
    this.size = key;
  }

  /** Start over (replay / next loop). */
  reset() {
    this.size = "";
    this.seed = Math.random() * 100;
  }

  /** Mouse / finger push (uv 0..1, y up; delta in uv per second). */
  push(x: number, y: number, dx: number, dy: number) {
    this.ptr = { x, y, dx, dy };
  }

  private run(p: Prog, target: Fbo | null, set: (u: Prog["u"]) => void, tx: [number, number]) {
    const gl = this.kit.gl;
    gl.useProgram(p.p);
    gl.uniform2f(p.u.tx, tx[0], tx[1]);
    set(p.u);
    if (target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.viewport(0, 0, target.w, target.h);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private tex(unit: number, f: Fbo) {
    const gl = this.kit.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, f.tex);
    return unit;
  }

  /**
   * Advance the smoke to time T (seconds since this hit started) by dt and draw
   * it into the canvas (w×h, premultiplied blending already set by caller).
   */
  frame(l: SmokeLayer, g: GlParams, T: number, dtRaw: number, fade: number, aspect: number, phone: boolean, view: [number, number], time: number) {
    const gl = this.kit.gl;
    const P = this.kit.progs;
    const look = FLUID_LOOK[phone ? "phone" : "desktop"];
    this.ensure(aspect, look);
    const dt = Math.min(dtRaw, 1 / 30) * g.speed;
    const sx: [number, number] = [1 / this.vel.r.w, 1 / this.vel.r.h];
    const dx: [number, number] = [1 / this.dye.r.w, 1 / this.dye.r.h];
    gl.disable(gl.BLEND);

    // ── emit: each puff pushes hardest at the start, then tapers off ──
    let env = 0;
    let push = 0;
    for (const [on, off] of hitPuffWindows(l)) {
      if (T < on || T > off + 0.05) continue;
      const len = Math.max(0.15, off - on);
      const k = (T - on) / len;
      const e = smooth(0, Math.min(0.12, len * 0.3), T - on) * (1 - smooth(0.55, 1, k));
      env = Math.max(env, e);
      push = Math.max(push, e * (1 - 0.55 * k));
    }
    // Velocities are in sim texels / second; U = one banner width.
    const U = this.vel.r.w;
    if (env > 0.002) {
      const spread = 0.1 + g.spread * 0.8; // radians the nozzle wanders inside its cone
      const ang = g.dir + spread * 0.5 * wob(time * (0.7 + g.swirl * 1.2), this.seed);
      const dir = [Math.sin(ang), Math.cos(ang)];
      const perp = [dir[1], -dir[0]];
      const V = FLUID_TUNE.vel * (0.22 + 0.85 * g.power) * (0.75 + g.size * 0.5) * (0.4 + 0.6 * push) * U;
      // Source size: a mouth (one small point) … a smoke machine (a wide slot).
      const r = FLUID_TUNE.r * (0.0004 + g.source * 0.0035) * (0.6 + g.size * 0.6);
      const pts = 1 + Math.round(g.source * g.source * 5);
      const width = g.source * g.source * 0.5;
      for (let i = 0; i < pts; i += 1) {
        const off = pts === 1 ? 0 : (i / (pts - 1) - 0.5) * width;
        const jit = (0.004 + (pts > 1 ? (0.6 * width) / pts : 0)) * wob(time * 5 + i * 1.7, this.seed + i * 7);
        const px = g.ox + (perp[0] * (off + jit)) / aspect;
        const py = g.oy + perp[1] * (off + jit);
        const v = V * (pts === 1 ? 1 : 0.8 + 0.2 * Math.cos(off * 9 + time * 3));
        this.splat(this.vel, [px, py], [dir[0] * v, dir[1] * v, 0, 0], r * 1.4 * FLUID_TUNE.vr, aspect, sx, 0.3, 0.9);
        // Wide sources lay many overlapping splats: share the dye between them so a
        // smoke machine does not turn into a flat grey sheet.
        const dens = (FLUID_TUNE.dens * (0.7 + 0.9 * g.amount) * env) / (1 + (pts - 1) * 0.45);
        this.splat(this.dye, [px, py], [dens, env, 0, 0], r, aspect, dx, 0.9, 0.45);
      }
    }
    if (this.ptr && l.interactive) {
      const p = this.ptr;
      this.splat(this.vel, [p.x, p.y], [p.dx * U * 0.25, p.dy * U * 0.25, 0, 0], 0.0015, aspect, sx, 0, 0);
      this.ptr = null;
    }

    // ── simulate ──
    this.run(P.curl, this.cu, (u) => gl.uniform1i(u.v, this.tex(0, this.vel.r)), sx);
    this.run(
      P.force,
      this.vel.w,
      (u) => {
        gl.uniform1i(u.v, this.tex(0, this.vel.r));
        gl.uniform1i(u.cu, this.tex(1, this.cu));
        gl.uniform1i(u.dye, this.tex(2, this.dye.r));
        gl.uniform1f(u.cf, FLUID_TUNE.curl * (3 + g.swirl * 20));
        gl.uniform1f(u.dt, dt);
        gl.uniform1f(u.buoy, FLUID_TUNE.buoy * g.rise * 0.22 * U);
        gl.uniform1f(u.wt, (0.01 + Math.max(0, -g.rise) * 0.12) * U);
        gl.uniform1f(u.turb, FLUID_TUNE.turb * (0.12 + g.swirl * 0.7) * U);
        gl.uniform1f(u.t, time);
      },
      sx,
    );
    this.vel.swap();
    this.run(P.div, this.dv, (u) => gl.uniform1i(u.v, this.tex(0, this.vel.r)), sx);
    this.run(
      P.clear,
      this.prs.w,
      (u) => {
        gl.uniform1i(u.u, this.tex(0, this.prs.r));
        gl.uniform1f(u.v, 0.8);
      },
      sx,
    );
    this.prs.swap();
    for (let i = 0; i < look.iters; i += 1) {
      this.run(
        P.jacobi,
        this.prs.w,
        (u) => {
          gl.uniform1i(u.p, this.tex(0, this.prs.r));
          gl.uniform1i(u.dv, this.tex(1, this.dv));
        },
        sx,
      );
      this.prs.swap();
    }
    this.run(
      P.grad,
      this.vel.w,
      (u) => {
        gl.uniform1i(u.p, this.tex(0, this.prs.r));
        gl.uniform1i(u.v, this.tex(1, this.vel.r));
      },
      sx,
    );
    this.vel.swap();
    // Blown smoke slows down as it meets still air; harder blows carry further.
    const V0 = (0.22 + 0.85 * g.power) * (0.75 + g.size * 0.5);
    const drag = FLUID_TUNE.drag * Math.min(3, Math.max(0.35, V0 / (0.3 + 0.6 * g.size)));
    this.run(
      P.advect,
      this.vel.w,
      (u) => {
        gl.uniform1i(u.vel, this.tex(0, this.vel.r));
        gl.uniform1i(u.src, this.tex(0, this.vel.r));
        gl.uniform1f(u.dt, dt);
        gl.uniform4f(u.dis, drag, drag, 0, 0);
      },
      sx,
    );
    this.vel.swap();
    const fadeRate = 0.05 + Math.pow(1 - g.linger, 1.6) * 1.1 + g.source * g.source * 0.25;
    this.run(
      P.advect,
      this.dye.w,
      (u) => {
        gl.uniform1i(u.vel, this.tex(0, this.vel.r));
        gl.uniform1i(u.src, this.tex(1, this.dye.r));
        gl.uniform1f(u.dt, dt);
        gl.uniform4f(u.dis, fadeRate, fadeRate + 0.7, 0, 0);
      },
      sx,
    );
    this.dye.swap();

    // ── draw ──
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, view[0], view[1]);
    gl.enable(gl.BLEND);
    this.run(
      P.show,
      null,
      (u) => {
        gl.uniform1i(u.dye, this.tex(0, this.dye.r));
        gl.uniform3f(u.c1, ...g.c1);
        gl.uniform3f(u.c2, ...g.c2);
        gl.uniform1f(u.amt, g.amount * FLUID_TUNE.alpha);
        gl.uniform1f(u.lightK, FLUID_TUNE.light);
        gl.uniform1f(u.fade, fade);
        gl.uniform1f(u.rainbow, g.rainbow);
        gl.uniform1f(u.t, time);
        gl.uniform1f(u.ar, aspect);
      },
      dx,
    );
  }

  private splat(target: Dbl, pt: [number, number], col: [number, number, number, number], r: number, aspect: number, tx: [number, number], lump: number, mixm: number) {
    const gl = this.kit.gl;
    this.run(
      this.kit.progs.splat,
      target.w,
      (u) => {
        gl.uniform1i(u.u, this.tex(0, target.r));
        gl.uniform1f(u.ar, aspect);
        gl.uniform4f(u.col, ...col);
        gl.uniform2f(u.pt, pt[0], pt[1]);
        gl.uniform1f(u.r, r);
        gl.uniform1f(u.seed, this.seed + performance.now() * 0.0007);
        gl.uniform1f(u.lump, lump);
        gl.uniform1f(u.mixm, mixm);
      },
      tx,
    );
    target.swap();
  }

  destroy() {
    this.free();
    this.size = "";
  }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
