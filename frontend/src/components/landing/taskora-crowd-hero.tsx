"use client";

/* Real-time workspace hero: a crowd walks past, a task event pops over one
   person, a quick message is typed, a task card flies along an arc, and the
   status update comes back. Adapted with local Open Peeps (CC0) & canvas beams. */
import Link from "next/link";
import { useEffect, useRef } from "react";
import { animate, stagger } from "motion";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";

const PEEPS = [
  "/peeps/01.svg",
  "/peeps/02.svg",
  "/peeps/03.svg",
  "/peeps/04.svg",
  "/peeps/05.svg",
  "/peeps/06.svg",
  "/peeps/07.svg",
  "/peeps/08.svg",
  "/peeps/09.svg",
  "/peeps/10.svg",
  "/peeps/11.svg",
  "/peeps/12.svg",
  "/peeps/13.svg",
  "/peeps/14.svg",
];

export type Reach = {
  tag: string;
  tc: "caution" | "route" | "plain";
  signal: string;
  lab: string;
  line: string;
  rtag: string;
  rc: "caution" | "route" | "plain";
  reply: string;
};

const DEFAULT_DATA: Reach[] = [
  {
    tag: "Assigned",
    tc: "route",
    signal: "TSK-14 assigned to Priya",
    lab: "New task",
    line: "Define workspace invite permissions",
    rtag: "Accepted",
    rc: "route",
    reply: "On it, starting today.",
  },
  {
    tag: "Deadline",
    tc: "caution",
    signal: "TSK-08 is due tomorrow",
    lab: "Reminder",
    line: "Drag rollback ships tomorrow —",
    rtag: "In review",
    rc: "plain",
    reply: "PR is up, needs one more look.",
  },
  {
    tag: "Blocked",
    tc: "caution",
    signal: "TSK-11 is waiting on design",
    lab: "Nudge",
    line: "Need the final mockups to unblock",
    rtag: "Resolved",
    rc: "route",
    reply: "Uploaded to the task just now.",
  },
  {
    tag: "Comment",
    tc: "plain",
    signal: "Rahul commented on TSK-05",
    lab: "Reply",
    line: "Looks good, one small change —",
    rtag: "Done",
    rc: "route",
    reply: "Updated and moved to Completed.",
  },
];

const CSS = `
.rch{--base:#fafafa;--c1:#d4d4d4;--c2:#e4e4e4;--c3:#dcdcdc;--c4:#eeeeee;--ac:17,17,17;--route2:#000000;--tint:#f0f0f0;--rline:#e4e4e4;--route:rgb(var(--ac));--panel:#ffffff;--ink:#111111;--ink2:#504e49;--muted:#6b6a65;--dome-mid:#fafafa;--dome-fade:rgba(250,250,250,.86);--dome-end:rgba(250,250,250,0);--line-b:rgba(17,17,17,.12)}
.dark .rch{--base:#0a0a0a;--c1:#262626;--c2:#1f1f1f;--c3:#2b2b2b;--c4:#1a1a1a;--ac:235,235,235;--route2:#ffffff;--tint:#1f1f1f;--rline:#2a2a2a;--panel:#141414;--ink:#f5f5f5;--ink2:#b8b8b8;--muted:#9a9a9a;--dome-mid:#0a0a0a;--dome-fade:rgba(10,10,10,.86);--dome-end:rgba(10,10,10,0);--line-b:rgba(255,255,255,.14)}
.rch,.rch *{box-sizing:border-box}
.rch{position:relative;width:100%;height:100vh;min-height:900px;overflow:hidden;background:var(--base);color:var(--ink);font-family:var(--font-sans),ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.rch a{color:inherit;text-decoration:none}
.rch a:focus-visible,.rch button:focus-visible{outline:2px solid var(--route);outline-offset:2px}
.rch .bg{position:absolute;inset:0;overflow:hidden;background:var(--base)}
.rch .bg i{position:absolute;border-radius:50%;filter:blur(80px);opacity:.08;will-change:transform}
.rch .b1{left:-14%;top:48%;width:58%;height:84%;background:var(--c1);animation:rch-d1 24s ease-in-out infinite alternate}
.rch .b2{left:24%;top:58%;width:54%;height:76%;background:var(--c2);animation:rch-d2 28s ease-in-out infinite alternate}
.rch .b3{right:-16%;top:42%;width:56%;height:88%;background:var(--c3);animation:rch-d3 26s ease-in-out infinite alternate}
.rch .b4{left:52%;top:52%;width:26%;height:36%;background:var(--c4);animation:rch-d2 20s ease-in-out infinite alternate-reverse}
.rch .dome{position:absolute;left:-28%;right:-28%;top:-52%;height:112%;border-radius:50%;background:radial-gradient(closest-side,var(--dome-mid) 64%,var(--dome-fade) 78%,var(--dome-end) 100%)}
.rch .grain{position:absolute;inset:0;width:100%;height:100%;opacity:.05}
@keyframes rch-d1{to{transform:translate(9%,-7%) scale(1.08)}}
@keyframes rch-d2{to{transform:translate(-8%,-5%) scale(1.1)}}
@keyframes rch-d3{to{transform:translate(-7%,6%) scale(1.06)}}
.rch .fx{position:absolute;z-index:3;left:0;top:0;width:100%;height:100%;pointer-events:none}
.rch .nav{position:absolute;z-index:10;top:0;left:0;right:0;height:64px;border-bottom:1px solid var(--line-b)}
.rch .nav .in{max-width:1152px;height:100%;margin:0 auto;padding:0 16px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.rch .acts{display:flex;align-items:center;gap:8px}
.rch .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:0 14px;border-radius:6px;border:1px solid var(--line-b);background:var(--panel);color:var(--ink);font-family:var(--font-mono),ui-monospace,monospace;font-size:12px;font-weight:500;transition:background .15s,border-color .15s,transform .15s}
.rch .btn:hover{border-color:var(--route)}
.rch .btn:active{transform:scale(.98)}
.rch .btn.ghost{border-color:transparent;background:transparent}
.rch .btn.ghost:hover{background:var(--tint);border-color:transparent}
.rch .btn.pri{border-color:var(--route);background:var(--route);color:var(--base)}
.rch .btn.pri:hover{background:var(--route2);border-color:var(--route2)}
.rch .hero{position:absolute;z-index:6;left:0;right:0;top:92px;padding:0 16px;text-align:center}
.rch .kick{display:inline-flex;align-items:center;gap:8px;font-family:var(--font-mono),ui-monospace,monospace;font-size:11px;font-weight:500;letter-spacing:.18em;text-transform:uppercase;color:var(--ink2)}
.rch .kick i{width:6px;height:6px;border-radius:50%;background:var(--route)}
.rch h1{margin:18px 0 0;font-family:var(--font-serif),ui-serif,Georgia,serif;font-size:clamp(40px,8.4vw,88px);line-height:1.05;letter-spacing:-0.03em;font-weight:400;color:var(--ink)}
.rch h1 .w{display:inline-block}
.rch h1 em{font-style:italic;color:var(--route2)}
.rch .ph{position:relative;white-space:nowrap}
.rch .ph::after{content:"";position:absolute;z-index:-1;left:-.04em;right:-.04em;bottom:.09em;height:.28em;border-radius:.08em;background:var(--rline);transform:scaleX(0);transform-origin:0 50%;opacity:0}
.rch .ph.hit::after{animation:rch-mark 1.8s cubic-bezier(.5,0,.2,1)}
.rch .ph.lit::after{transform:none;opacity:1}
@keyframes rch-mark{0%{transform:scaleX(0);opacity:1}28%{transform:scaleX(1);opacity:1}76%{transform:scaleX(1);opacity:1}100%{transform:scaleX(1);opacity:0}}
.rch .lead{max-width:640px;margin:20px auto 0;font-size:16px;line-height:1.6;color:var(--muted)}
.rch .ctas{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:26px}
.rch .ctas .btn{height:42px;padding:0 22px;border-radius:6px;font-size:12px}
.rch .beacon{position:absolute;z-index:5;left:50%;top:414px;width:56px;height:56px;margin-left:-28px}
.rch .btile{width:100%;height:100%;border-radius:14px;background:#0a0a0a;border:1px solid var(--line-b);display:grid;place-items:center;box-shadow:0 8px 20px -12px rgba(0,0,0,.35)}
.dark .rch .btile{background:#161616;border-color:rgba(255,255,255,.22)}
.rch .btile img{width:34px;height:34px;display:block;border-radius:6px}
.rch .compose{position:absolute;z-index:5;left:50%;top:488px;pointer-events:none}
.rch .cen{position:absolute;left:0;top:0;transform:translateX(-50%);width:max-content}
.rch .cbox{display:flex;align-items:center;gap:8px;height:30px;padding:0 13px 0 5px;border-radius:999px;background:var(--panel);border:1px solid var(--line-b);box-shadow:0 10px 24px -14px rgba(0,0,0,.28);font-size:12.5px;color:var(--ink);white-space:nowrap;transform:scale(0);transform-origin:50% 0}
.rch .cbox .lab{height:20px;padding:0 8px;border-radius:999px;background:var(--tint);color:var(--route2);font:500 10.5px/20px var(--font-mono),ui-monospace,monospace}
.rch .caret{width:1.5px;height:14px;margin-left:-6px;background:var(--route);animation:rch-blink 1s steps(1) infinite}
@keyframes rch-blink{50%{opacity:0}}
.rch .crowd{position:absolute;z-index:2;left:0;right:0;top:540px;height:360px;pointer-events:none}
.rch .pw{position:absolute;left:0}
.rch .pe{width:100%;height:100%;will-change:transform;transform-origin:50% 88%}
.rch .hp{position:relative;width:100%;height:100%}
.rch .pw img{display:block;width:100%;height:100%;transition:filter .45s,transform .5s cubic-bezier(.3,1.6,.5,1)}
.rch .ok{position:absolute;left:64%;top:8%;width:24px;height:24px;border-radius:50%;background:var(--route);border:2px solid var(--base);display:grid;place-items:center;transform:scale(0);transition:transform .45s cubic-bezier(.3,1.7,.5,1)}
.rch .ok svg{width:13px;height:13px}
.rch .pw.done .ok{transform:scale(1)}
.rch .tip{position:absolute;z-index:4;left:0;top:0;pointer-events:none;will-change:transform}
.rch .tip .cen{top:auto;bottom:0}
.rch .tbox{position:relative;display:flex;align-items:center;gap:8px;height:36px;padding:0 13px 0 7px;border-radius:8px;background:var(--panel);border:1px solid var(--line-b);box-shadow:0 14px 30px -16px rgba(0,0,0,.25),0 2px 6px -2px rgba(0,0,0,.08);font-size:12.5px;font-weight:500;color:var(--ink);white-space:nowrap;transform:scale(0);transform-origin:50% 100%}
.rch .tbox::after{content:"";position:absolute;left:50%;bottom:-5px;width:9px;height:9px;margin-left:-5px;background:var(--panel);border-right:1px solid var(--line-b);border-bottom:1px solid var(--line-b);transform:rotate(45deg)}
.rch .tbox.reply{font-weight:500}
.rch .tg{display:inline-flex;align-items:center;height:22px;padding:0 7px;border-radius:5px;font-family:var(--font-mono),ui-monospace,monospace;font-size:10.5px;font-weight:500}
.rch .tg.route{color:#111111;background:#ebebeb}
.dark .rch .tg.route{color:#f5f5f5;background:#262626}
.rch .tg.caution{color:#633806;background:#FFF3C4}
.rch .tg.plain{color:#555555;background:#f2f2f2}
.dark .rch .tg.plain{color:#c4c4c4;background:#222222}
@media (max-width:767px){
  .rch{height:auto;min-height:0;overflow:visible}
  .rch .nav{position:relative;top:auto;left:auto;right:auto}
  .rch .hero{position:relative;top:auto;left:auto;right:auto;padding:56px 16px 64px}
  .rch .fx,.rch .crowd,.rch .beacon,.rch .compose{display:none}
  .rch .ph{white-space:normal}
}
@media (prefers-reduced-motion:reduce){.rch *{animation:none!important;transition:none!important}}
`;

export interface TaskoraCrowdHeroProps {
  data?: Reach[];
  className?: string;
}

export function TaskoraCrowdHero({
  data = DEFAULT_DATA,
  className = "",
}: TaskoraCrowdHeroProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const $ = (s: string) => root.querySelector(s) as HTMLElement | null;
    const fx = $(".fx") as HTMLCanvasElement | null;
    const crowd = $(".crowd");
    const btile = $(".btile");
    const cbox = $(".cbox");
    const clab = $(".cbox .lab");
    const ctxt = $(".cbox .txt");
    if (!fx || !crowd || !btile || !cbox || !clab || !ctxt) return;

    const fxEl = fx;
    const crowdEl = crowd;
    const btileEl = btile;
    const cboxEl = cbox;
    const clabEl = clab;
    const ctxtEl = ctxt;

    const mobileMq = window.matchMedia("(max-width: 767px)");
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    let raf = 0;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    let themeMo: MutationObserver | null = null;
    let visibilityHandler: (() => void) | null = null;
    let pointerAttached = false;
    let S: Array<{
      tip: HTMLDivElement;
      box: HTMLElement;
      p: any;
      d?: Reach;
      t0: number;
      st: number;
      ly: number;
      hx: number;
      ty: number;
    }> = [];

    let mx = 0;
    let tmx = 0;
    let W = root.clientWidth;
    let H = root.clientHeight;

    function onMove(e: PointerEvent) {
      if (!root || W <= 0) return;
      tmx = (e.clientX - root.getBoundingClientRect().left) / W - 0.5;
    }

    const teardownAnimation = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      ro?.disconnect();
      ro = null;
      io?.disconnect();
      io = null;
      themeMo?.disconnect();
      themeMo = null;
      if (visibilityHandler) {
        document.removeEventListener("visibilitychange", visibilityHandler);
        visibilityHandler = null;
      }
      if (pointerAttached) {
        window.removeEventListener("pointermove", onMove);
        pointerAttached = false;
      }
      S.forEach((s) => s.tip.remove());
      S = [];
      crowdEl.innerHTML = "";
      const ctx = fxEl.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, fxEl.width, fxEl.height);
    };

    const setup = () => {
      teardownAnimation();

      if (mobileMq.matches) {
        return;
      }

      const ctx2d = fxEl.getContext("2d");
      if (!ctx2d) return;
      const g: CanvasRenderingContext2D = ctx2d;

      const frozen = !!navigator.webdriver || reducedMq.matches;
      const A: typeof animate | null = frozen ? null : animate;
      let seed = frozen ? 11 : (Math.random() * 1e9) | 0;
      const rnd = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const ease = (k: number) =>
        k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = () => {
        W = root.clientWidth;
        H = root.clientHeight;
        fxEl.width = W * dpr;
        fxEl.height = H * dpr;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      size();
      ro = new ResizeObserver(size);
      ro.observe(root);

      let isDark = document.documentElement.classList.contains("dark");
      let AC = isDark ? "235,235,235" : "17,17,17";
      let COL = `rgb(${AC})`;
      let al = (o: number) => `rgba(${AC},${o})`;

      const BY = 442;
      const TOP = 540;
      const BH = 360;
      const P: any[] = [];

      const fade = (p: any) => {
        const base = `blur(${Math.max(0, (74 - p.t) * 0.045).toFixed(2)}px) contrast(${(0.36 + 0.3 * p.depth).toFixed(2)}) brightness(${(1 / (0.68 + 0.15 * p.depth)).toFixed(2)})`;
        return isDark ? `invert(1) ${base}` : base;
      };

      function place(p: any, anywhere: boolean) {
        p.t = 31 + rnd() * 54;
        p.depth = (p.t - 31) / 54;
        p.w = 146 + (p.t - 31.8) * 2.62;
        p.h = p.w * 1.35;
        p.dir = rnd() < 0.5 ? 1 : -1;
        p.speed = 108 / (12 + rnd() * 26);
        p.x = anywhere ? -4 + rnd() * 108 : p.dir > 0 ? -10 : 110;
        p.v = 1;
        p.state = "walk";
        p.reached = false;
        p.ph = rnd() * 6.283;
        p.f = 1.5 + p.speed * 0.22;
        p.bob = 0;
        p.px = (p.x / 100) * W;
        p.el.className = "pw";
        p.el.style.cssText = `top:${p.t.toFixed(2)}%;width:${p.w.toFixed(1)}px;height:${p.h.toFixed(1)}px;z-index:${p.t | 0}`;
        p.img.src = PEEPS[(rnd() * PEEPS.length) | 0];
        p.img.style.filter = fade(p);
        p.img.style.transform = `scaleX(${p.dir})`;
      }

      const crowdCount = W < 1280 ? 28 : 42;
      for (let i = 0; i < crowdCount; i++) {
        const el = document.createElement("div");
        el.innerHTML =
          '<div class="pe"><div class="hp"><img alt="" draggable="false" decoding="async"><i class="ok"><svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i></div></div>';
        const okSvg = el.querySelector(".ok svg") as SVGElement | null;
        if (okSvg) okSvg.style.color = isDark ? "#0a0a0a" : "#ffffff";
        crowdEl.appendChild(el);
        const pe = el.firstChild as HTMLElement;
        const hp = pe.firstChild as HTMLElement;
        const img = el.querySelector("img") as HTMLImageElement;
        const p = { el, pe, hp, img };
        place(p, true);
        P.push(p);
      }

      const syncThemeStyles = () => {
        isDark = document.documentElement.classList.contains("dark");
        AC =
          getComputedStyle(root).getPropertyValue("--ac").trim() ||
          (isDark ? "235,235,235" : "17,17,17");
        COL = `rgb(${AC})`;
        al = (o: number) => `rgba(${AC},${o})`;
        for (const p of P) {
          if (p.state === "walk") {
            p.img.style.filter = fade(p);
          } else {
            p.img.style.filter = isDark ? "invert(1)" : "none";
          }
          const okSvg = p.el.querySelector(".ok svg") as SVGElement | null;
          if (okSvg) okSvg.style.color = isDark ? "#0a0a0a" : "#ffffff";
        }
      };

      themeMo = new MutationObserver(syncThemeStyles);
      themeMo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });

      const head = (p: any): [number, number] => [
        p.px,
        TOP + (BH * p.t) / 100 - p.h / 2 + p.h * 0.3 + p.bob,
      ];

      S = [0, 1, 2].map(() => {
        const tip = document.createElement("div");
        tip.className = "tip";
        tip.innerHTML = '<div class="cen"><div class="tbox"></div></div>';
        root.appendChild(tip);
        return {
          tip,
          box: tip.querySelector(".tbox") as HTMLElement,
          p: null,
          t0: 0,
          st: 0,
          ly: 0,
          hx: 0,
          ty: 0,
        };
      });

      let comp: { d: Reach; t0: number; n: number } | null = null;
      const pop = (el: HTMLElement, on: boolean) => {
        if (A) {
          A(
            el,
            { scale: on ? [0, 1] : [1, 0], opacity: on ? [0, 1] : [1, 0] },
            on
              ? { type: "spring", stiffness: 420, damping: 22 }
              : { duration: 0.2 },
          );
        } else {
          el.style.transform = `scale(${on ? 1 : 0})`;
          el.style.opacity = on ? "1" : "0";
        }
      };

      const flip = (s: (typeof S)[number]) => {
        const d = s.d!;
        const set = () => {
          s.box.className = "tbox reply";
          s.box.innerHTML = `<span class="tg ${d.rc}">${d.rtag}</span>“${d.reply}”`;
        };
        if (A) {
          A(s.box, { rotateX: [0, 90] }, { duration: 0.14, ease: "easeIn" }).then(
            () => {
              set();
              A(
                s.box,
                { rotateX: [-90, 0] },
                { type: "spring", stiffness: 480, damping: 20 },
              );
            },
          );
        } else {
          set();
        }
      };

      const hop = (p: any) => {
        if (A) {
          A(
            p.hp,
            { y: [0, -26, 0], scale: [1, 1.06, 1] },
            { duration: 0.6, ease: [0.3, 0, 0.3, 1] },
          );
        }
      };

      const bump = (k: number) => {
        if (A) {
          A(
            btileEl,
            { scale: [1, k, 1] },
            { duration: 0.45, ease: [0.3, 0, 0.2, 1] },
          );
        }
      };

      const hit = (c: string) => {
        if (frozen) return;
        const e = $("." + c);
        if (!e) return;
        e.classList.remove("hit");
        void e.offsetWidth;
        e.classList.add("hit");
      };

      let side = 1;
      let di = 0;
      let nextAt = 0.6;

      function pick() {
        const act = S.filter((s) => s.p).map((s) => s.p.px);
        const cx = W / 2;
        const ok = (p: any) => {
          if (p.state !== "walk" || p.reached || p.t < 47) return false;
          const f = p.px + ((p.dir * p.speed) / 100) * W * 2.4;
          return (
            p.px > W * 0.13 &&
            p.px < W * 0.87 &&
            f > W * 0.1 &&
            f < W * 0.9 &&
            Math.abs(p.px - cx) > 120 &&
            act.every((a) => Math.abs(a - p.px) > 400)
          );
        };
        let c = P.filter(ok);
        const pref = c.filter((p) => (p.px - cx) * side > 0);
        if (pref.length) c = pref;
        if (!c.length) return null;
        side = -side;
        return c[(rnd() * c.length) | 0];
      }

      function start(now: number) {
        const s = S.find((slot) => !slot.p);
        if (!s) {
          nextAt = now + 0.2;
          return;
        }
        const p = pick();
        if (!p) {
          nextAt = now + 0.3;
          return;
        }
        s.p = p;
        s.d = data[di++ % data.length];
        s.t0 = now;
        s.st = 0;
        s.ly = 0;
        nextAt = now + 2.4;
        p.state = "locked";
        p.el.style.zIndex = 200;
        p.img.style.filter = isDark ? "invert(1)" : "none";
        p.img.style.transform = `scaleX(${p.dir}) scale(1.07)`;
      }

      /* Draw a small task card (rounded rectangle with a check mark) instead of an envelope */
      const taskCard = (x: number, y: number, rot: number, sc: number) => {
        g.save();
        g.translate(x, y);
        g.rotate(rot);
        g.scale(sc, sc);
        g.globalAlpha = 1;
        g.setLineDash([]);
        g.shadowColor = al(0.32);
        g.shadowBlur = 10;
        g.fillStyle = isDark ? "#141414" : "#ffffff";
        g.strokeStyle = COL;
        g.lineWidth = 2;
        g.lineJoin = "round";
        g.lineCap = "round";
        g.beginPath();
        g.roundRect(-15, -10.5, 30, 21, 4);
        g.fill();
        g.shadowBlur = 0;
        g.stroke();
        g.beginPath();
        g.moveTo(-6, 0.5);
        g.lineTo(-1.5, 4.8);
        g.lineTo(7, -4.5);
        g.stroke();
        g.restore();
      };

      function drawReach(
        s: (typeof S)[number],
        a: number,
        now: number,
        hx: number,
        hy: number,
      ) {
        const p = s.p;
        const P0: [number, number] = [W / 2, BY];
        const P1: [number, number] = [
          (P0[0] + hx) / 2,
          Math.min(BY, hy) - (26 + Math.abs(hx - P0[0]) * 0.07),
        ];
        const B = (u: number): [number, number] => {
          const v = 1 - u;
          return [
            v * v * P0[0] + 2 * v * u * P1[0] + u * u * hx,
            v * v * P0[1] + 2 * v * u * P1[1] + u * u * hy,
          ];
        };
        const seg = (u0: number, u1: number, n: number) => {
          g.beginPath();
          for (let i = 0; i <= n; i++) {
            const q = B(u0 + ((u1 - u0) * i) / n);
            if (i) g.lineTo(q[0], q[1]);
            else g.moveTo(q[0], q[1]);
          }
          g.stroke();
        };

        g.strokeStyle = COL;
        g.lineCap = "round";

        if (a < 3.75) {
          const R = p.w * 0.27;
          const k = Math.min(1, a / 0.5);
          const e = 1 - Math.pow(1 - k, 3);
          g.save();
          g.translate(hx, hy);
          g.rotate(now * 1.2);
          g.globalAlpha = 0.9 * k;
          g.lineWidth = 2;
          g.setLineDash([R * 0.5, R * 0.285]);
          g.beginPath();
          g.arc(0, 0, R * (2.2 - 1.2 * e), 0, 6.2832);
          g.stroke();
          g.restore();
        }

        if (a < 6.2) {
          g.save();
          g.lineWidth = 1.2;
          if (a < 3.75) {
            g.globalAlpha = 0.55;
            g.setLineDash([3, 6]);
            g.lineDashOffset = -now * 24;
            seg(0, Math.min(1, a / 0.6), 28);
          } else {
            g.globalAlpha = 0.35 * Math.min(1, (6.2 - a) / 0.4);
            seg(0, 1, 28);
          }
          g.restore();
        }

        if (a >= 2.9 && a < 3.75) {
          const u = ease((a - 2.9) / 0.85);
          g.save();
          g.shadowColor = al(0.45);
          g.shadowBlur = 10;
          for (let i = 0; i < 14; i++) {
            const u1 = u - (0.46 * i) / 14;
            const u0 = u - (0.46 * (i + 1)) / 14;
            if (u1 <= 0) break;
            const f = 1 - i / 14;
            g.globalAlpha = f * 0.2;
            g.lineWidth = 14 * f;
            seg(Math.max(0, u0), u1, 3);
            g.globalAlpha = f * 0.9;
            g.lineWidth = 5 * f + 1;
            seg(Math.max(0, u0), u1, 3);
          }
          g.restore();
          const q = B(u);
          const q2 = B(Math.min(1, u + 0.02));
          const dx = q2[0] - q[0];
          taskCard(
            q[0],
            q[1],
            Math.atan2(q2[1] - q[1], Math.abs(dx) || 1e-6) *
              (dx >= 0 ? 1 : -1) *
              0.6,
            Math.min(1, (a - 2.9) / 0.15),
          );
        }

        if (a >= 3.75 && a < 4.4) {
          const k = (a - 3.75) / 0.65;
          const e = 1 - Math.pow(1 - k, 3);
          g.save();
          g.globalAlpha = 1 - k;
          g.lineWidth = 2.5;
          g.beginPath();
          g.arc(hx, hy, p.w * 0.2 + e * p.w * 0.32, 0, 6.2832);
          g.stroke();
          g.lineWidth = 2;
          for (let i = 0; i < 10; i++) {
            const an = (i / 10) * 6.2832 + s.t0;
            const r0 = p.w * 0.3 + e * p.w * 0.22;
            const r1 = r0 + 12 * (1 - k);
            g.beginPath();
            g.moveTo(hx + Math.cos(an) * r0, hy + Math.sin(an) * r0);
            g.lineTo(hx + Math.cos(an) * r1, hy + Math.sin(an) * r1);
            g.stroke();
          }
          g.restore();
        }

        if (a >= 5.3 && a < 6) {
          const u = 1 - ease((a - 5.3) / 0.7);
          g.save();
          for (let i = 0; i < 8; i++) {
            const u0 = u + (0.22 * i) / 8;
            const u1 = u + (0.22 * (i + 1)) / 8;
            if (u0 >= 1) break;
            g.globalAlpha = (1 - i / 8) * 0.7;
            g.lineWidth = 3 * (1 - i / 10);
            seg(u0, Math.min(1, u1), 3);
          }
          const q = B(u);
          g.globalAlpha = 1;
          g.shadowColor = al(0.5);
          g.shadowBlur = 10;
          g.fillStyle = COL;
          g.beginPath();
          g.arc(q[0], q[1], 6, 0, 6.2832);
          g.fill();
          g.shadowBlur = 0;
          g.fillStyle = isDark ? "#0a0a0a" : "#ffffff";
          g.beginPath();
          g.arc(q[0], q[1], 2.4, 0, 6.2832);
          g.fill();
          g.restore();
        }
      }

      window.addEventListener("pointermove", onMove);
      pointerAttached = true;

      function tick(now: number, dt: number, draw: boolean) {
        mx += (tmx - mx) * Math.min(1, dt * 4);
        for (const p of P) {
          const tv = p.state === "walk" ? 1 : p.state === "locked" ? 0.45 : 0;
          p.v += (tv - p.v) * Math.min(1, dt * 5);
          p.x += p.dir * p.speed * p.v * dt;
          if ((p.x > 111 || p.x < -11) && p.state === "walk") place(p, false);
          const s = Math.sin(now * Math.PI * p.f + p.ph);
          p.bob = -Math.abs(s) * (1.5 + 2.5 * p.depth) * p.v;
          p.px = (p.x / 100) * W - mx * p.depth * W * 0.02;
          if (draw) {
            p.pe.style.transform = `translate3d(${(p.px - p.w / 2).toFixed(1)}px,${(-p.h / 2 + p.bob).toFixed(1)}px,0) rotate(${(s * 0.7 * p.v).toFixed(2)}deg)`;
          }
        }
        if (now >= nextAt) start(now);
        if (draw) g.clearRect(0, 0, W, H);
        for (const s of S) {
          if (!s.p) continue;
          const a = now - s.t0;
          const p = s.p;
          const d = s.d!;
          if (s.st < 1 && a >= 0.9) {
            s.st = 1;
            s.box.className = "tbox";
            s.box.innerHTML = `<span class="tg ${d.tc}">${d.tag}</span>${d.signal}`;
            pop(s.box, true);
          }
          if (s.st < 2 && a >= 1.8) {
            s.st = 2;
            comp = { d, t0: now, n: -1 };
            clabEl.textContent = d.lab;
            ctxtEl.textContent = "";
            pop(cboxEl, true);
          }
          if (s.st < 3 && a >= 2.9) {
            s.st = 3;
            if (comp && comp.d === d) {
              pop(cboxEl, false);
              comp = null;
            }
            bump(1.16);
            hit("p1");
          }
          if (s.st < 4 && a >= 3.75) {
            s.st = 4;
            p.state = "read";
            p.reached = true;
            p.img.style.filter = isDark ? "invert(1)" : "none";
            hop(p);
          }
          if (s.st < 5 && a >= 4.45) {
            s.st = 5;
            flip(s);
            hit("p2");
          }
          if (s.st < 6 && a >= 6) {
            s.st = 6;
            bump(1.1);
            p.el.classList.add("done");
          }
          if (s.st < 7 && a >= 6.7) {
            s.st = 7;
            pop(s.box, false);
            p.state = "walk";
            p.el.style.zIndex = p.t | 0;
            p.img.style.transform = `scaleX(${p.dir})`;
            p.img.style.filter = isDark ? "invert(1)" : "none";
          }
          if (a >= 7.1) {
            s.p = null;
            continue;
          }
          if (draw) {
            const [hx, hy] = head(p);
            s.hx = hx;
            s.ty = hy - p.h * 0.21 - 14;
            let lift = 0;
            for (const o of S) {
              if (
                o !== s &&
                o.p &&
                o.t0 < s.t0 &&
                Math.abs(o.hx - hx) < 350 &&
                Math.abs(o.ty - s.ty) < 46
              ) {
                lift = -46;
              }
            }
            s.ly += (lift - s.ly) * Math.min(1, dt * 8);
            s.tip.style.transform = `translate(${hx.toFixed(1)}px,${(s.ty + s.ly).toFixed(1)}px)`;
            drawReach(s, a, now, hx, hy);
          }
        }
        if (comp) {
          const L = comp.d.line;
          const n = Math.ceil(Math.min(1, (now - comp.t0) / 0.8) * L.length);
          if (n !== comp.n) {
            comp.n = n;
            ctxtEl.textContent = L.slice(0, n);
          }
        }
      }

      if (frozen) {
        let i = 0;
        for (; i < 1500; i++) {
          tick(i / 60, 1 / 60, false);
          if (
            i > 420 &&
            S.filter((s) => s.p).length > 1 &&
            S.some((s) => s.p && i / 60 - s.t0 > 3.32 && i / 60 - s.t0 < 3.4)
          ) {
            break;
          }
        }
        tick(i / 60, 0, true);
        $(".p1")?.classList.add("lit");
      } else {
        animate(
          root.querySelectorAll("h1 .w"),
          {
            opacity: [0, 1],
            y: [28, 0],
            filter: ["blur(10px)", "blur(0px)"],
          },
          { duration: 0.9, ease: [0.2, 0.7, 0.2, 1], delay: stagger(0.08) },
        );
        animate(
          root.querySelectorAll(".kick,.lead,.ctas"),
          { opacity: [0, 1], y: [16, 0] },
          {
            duration: 0.8,
            ease: [0.2, 0.7, 0.2, 1],
            delay: stagger(0.1, { startDelay: 0.25 }),
          },
        );
        animate(
          btileEl,
          { scale: [0, 1] },
          { type: "spring", stiffness: 300, damping: 16, delay: 0.6 },
        );
        animate(crowdEl, { opacity: [0, 1] }, { duration: 0.9 });

        let last = performance.now();
        let now = 0;
        let isVisible = true;
        let isTabVisible = !document.hidden;

        const loop = (ms: number) => {
          if (!isVisible || !isTabVisible) {
            raf = 0;
            return;
          }
          const dt = Math.min(0.25, Math.max(0, (ms - last) / 1000));
          last = ms;
          now += dt;
          tick(now, dt, true);
          raf = requestAnimationFrame(loop);
        };

        const syncRunning = () => {
          if (isVisible && isTabVisible) {
            if (!raf) {
              last = performance.now();
              raf = requestAnimationFrame(loop);
            }
          } else if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        };

        io = new IntersectionObserver(
          (entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
            syncRunning();
          },
          { threshold: 0.02 },
        );
        io.observe(root);

        visibilityHandler = () => {
          isTabVisible = !document.hidden;
          syncRunning();
        };
        document.addEventListener("visibilitychange", visibilityHandler);

        syncRunning();
      }
    };

    setup();

    const onBreakpointOrMotionChange = () => setup();
    mobileMq.addEventListener("change", onBreakpointOrMotionChange);
    reducedMq.addEventListener("change", onBreakpointOrMotionChange);

    return () => {
      mobileMq.removeEventListener("change", onBreakpointOrMotionChange);
      reducedMq.removeEventListener("change", onBreakpointOrMotionChange);
      teardownAnimation();
    };
  }, [data]);

  return (
    <div ref={ref} className={`rch ${className}`}>
      <style>{CSS}</style>
      <div className="bg" aria-hidden="true">
        <div className="bg-faint-grid absolute inset-0" />
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
        <i className="b4" />
        <div className="dome" />
        <svg className="grain">
          <filter id="rch-n">
            <feTurbulence
              type="fractalNoise"
              baseFrequency=".8"
              numOctaves={2}
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#rch-n)" />
        </svg>
      </div>

      <header className="nav">
        <div className="in">
          <BrandLogo href="/" size="sm" />
          <div className="acts">
            <ThemeToggle />
            <Link className="btn ghost" href="/login">
              Log in
            </Link>
            <Link className="btn pri" href="/register">
              Create account
            </Link>
          </div>
        </div>
      </header>

      <section className="hero" aria-label="Taskora introduction">
        <span className="kick">
          <i aria-hidden="true" />
          Real-time team workspace
        </span>
        <h1>
          <span className="ph p1">
            <span className="w">Plan</span> <span className="w">work.</span>
          </span>{" "}
          <span className="ph p2">
            <em>
              <span className="w">Ship</span>{" "}
              <span className="w">faster.</span>
            </em>
          </span>
        </h1>
        <p className="lead">
          Kanban boards, live teammate presence and role-based workspaces in one
          calm place, so everyone sees updates the moment they happen.
        </p>
        <div className="ctas">
          <Link className="btn pri" href="/register">
            Create account
          </Link>
          <Link className="btn" href="/login">
            Log in
          </Link>
        </div>
      </section>

      <div className="crowd" aria-hidden="true" />
      <canvas className="fx" aria-hidden="true" />
      <div className="beacon" aria-hidden="true">
        <div className="btile">
          <img src="/icon.svg" alt="" />
        </div>
      </div>
      <div className="compose" aria-hidden="true">
        <div className="cen">
          <div className="cbox">
            <span className="lab" />
            <span className="txt" />
            <i className="caret" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default TaskoraCrowdHero;
