"use client";
import { useEffect, useRef } from "react";

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
// Contour ("isobar") field: value-noise height map, slowly drifting; lines thicken + glow molten near the pointer.
const FRAG = `precision mediump float;
uniform vec2 r;uniform float t;uniform vec2 m;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec2 uv=gl_FragCoord.xy/r.y;
 vec2 q=uv*2.2+vec2(t*.018,-t*.011);
 float v=n(q)*.62+n(q*2.1+3.7)*.28+n(q*4.3-t*.02)*.1;
 float d=distance(gl_FragCoord.xy/r,m);
 v+=.22*exp(-d*d*9.);
 float k=v*14.;
 float l=abs(fract(k)-.5)/fwidth(k);
 float line=1.-min(l,1.);
 float hot=exp(-d*d*14.);
 vec3 bone=vec3(.937,.91,.855),mol=vec3(1.,.353,.122);
 vec3 c=mix(bone,mol,hot*.9);
 float a=line*(.075+hot*.3);
 gl_FragColor=vec4(c*a,a);
}`;

/** Lightweight raw-WebGL contour field behind the hero (half resolution, paused off-screen / hidden tab). */
export default function FieldShader({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true, powerPreference: "low-power" });
    if (!gl) return;
    gl.getExtension("OES_standard_derivatives");
    const fragSrc = "#extension GL_OES_standard_derivatives : enable\n" + FRAG;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return;
    const pr = gl.createProgram()!;
    gl.attachShader(pr, vs);
    gl.attachShader(pr, fs);
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(pr, "r");
    const uT = gl.getUniformLocation(pr, "t");
    const uM = gl.getUniformLocation(pr, "m");
    const scale = 0.5;
    let mx = 0.72, my = 0.55, tx = mx, ty = my;
    const resize = () => {
      const b = cv.getBoundingClientRect();
      cv.width = Math.max(2, Math.floor(b.width * scale));
      cv.height = Math.max(2, Math.floor(b.height * scale));
      gl.viewport(0, 0, cv.width, cv.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const onMove = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect();
      tx = (e.clientX - b.left) / b.width;
      ty = 1 - (e.clientY - b.top) / b.height;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    let raf = 0, vis = true;
    const t0 = performance.now();
    const loop = (now: number) => {
      raf = 0;
      if (!vis || document.hidden) return;
      mx += (tx - mx) * 0.05;
      my += (ty - my) * 0.05;
      gl.uniform2f(uR, cv.width, cv.height);
      gl.uniform1f(uT, (now - t0) / 1000);
      gl.uniform2f(uM, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      vis = e.isIntersecting;
      if (vis && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    const onVis = () => {
      if (!document.hidden && vis && !raf) raf = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVis);
    cv.style.opacity = "1";
    return () => {
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none opacity-0 transition-opacity duration-[1500ms] ${className}`} />;
}
