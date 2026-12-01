"use client";
/* eslint-disable @next/next/no-img-element -- previews of hosted email pictures (any host) */

/**
 * D292 Newsletter Studio. Owner: "copy and paste the print studio and use it
 * as a template ... the only difference is that the email newsletter can have
 * gifs, moving elements, and effects like smoke". So this is the Print Studio
 * shell (numbered cards, page tabs, the REAL Banner Studio filling the width)
 * where each "page" is one newsletter section. Banner Studio runs in its
 * normal (website) mode, so every motion tool is there: smoke & fog,
 * entrances, intro curtain, animations. Email can't run code, so a section
 * goes out as a picture: Make picture (still) or Make it move (the studio
 * films the section for a few seconds and the server joins it into a GIF).
 * The shared header and footer stay in the Header & footer tab.
 */
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Input } from "@/components/admin/ui";
import { DesignedBanner } from "@/components/site/DesignedBanner";
import { BrandBannersRow } from "@/components/admin/banner-studio/BannerEditorShell";
import { ContentImageField, type MediaChoice } from "@/components/admin/ContentImageField";
import { blankBlock, newBlockId, normalizeCanvas, renderCanvasEmail, type CanvasBlock, type CanvasDoc, type RenderOpts } from "@/lib/cms/newsletter-canvas-core";
import { EMAIL_DESIGN_SHAPES, EMAIL_HEIGHT_MAX, EMAIL_HEIGHT_MIN, EMAIL_SHAPE_HEIGHT, designHash, designIssues, designStale, emailHeightOf, reshapeEmailDesign, resizeEmailDesign } from "@/lib/cms/newsletter-design-core";
import { DESIGN_GIF_W, DESIGN_REC_MAX_FRAMES } from "@/lib/cms/newsletter-polish-core";
import { exportPlan, stillDesign } from "@/lib/brand/brand-sizes-core";
import { saveCanvasAction, testSendCanvasAction } from "@/app/admin/newsletter/canvas/actions";
import { saveDesignGifAction, saveDesignPictureAction } from "@/app/admin/newsletter/canvas/design-actions";

const BannerStudio = dynamic(() => import("@/components/admin/banner-studio/BannerStudio"), {
  ssr: false,
  loading: () => <p className="text-xs text-[var(--admin-text-muted)]">Loading the design studio…</p>,
});

type DesignBlock = Extract<CanvasBlock, { type: "design" }>;
const CARD = "rounded-[var(--admin-radius-sm)] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4";
const input = "rounded border border-white/15 bg-black/40 px-2 py-1 text-sm text-white";
const chip = "rounded border px-2 py-1 text-xs";
// D296: film the section at the canvas's own size (1408 wide, or 800 for square/tall).
// Drawing it 600 wide switched it to the phone layout (bigger, moved words).
const STILL_W = 1200; // the still picture's width (sharp at 600 in the email)
const SECONDS = [3, 5, 8] as const;
const isDesign = (b: CanvasBlock): b is DesignBlock => b.type === "design";
const draftKey = (id: string) => `gw.newsletterStudio.draft.${id}`;

export type StudioIssue = { id: string; title: string; status: string };

export function NewsletterStudio({
  postId,
  postTitle,
  initial,
  renderOpts,
  mediaChoices,
  issues,
}: {
  postId: string;
  postTitle: string;
  initial: CanvasDoc;
  renderOpts: RenderOpts;
  mediaChoices: MediaChoice[];
  issues: StudioIssue[];
}) {
  const [doc, setDocRaw] = useState<CanvasDoc>(initial);
  const [dirty, setDirty] = useState(false);
  const [curId, setCurId] = useState<string | null>(() => initial.blocks.find(isDesign)?.id ?? null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  // D295: a plain busy flag, not a transition. Updates inside an async transition wait until it ends,
  // so the recorder overlay never appeared and "Make picture" had nothing to photograph.
  const [pending, setPending] = useState(false);
  const [rec, setRec] = useState<{ design: DesignBlock["design"]; image: string; label: string } | null>(null);
  const [secs, setSecs] = useState<(typeof SECONDS)[number]>(5);
  const [testTo, setTestTo] = useState("");
  const [restore, setRestore] = useState<CanvasDoc | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const setDoc = (next: CanvasDoc | ((d: CanvasDoc) => CanvasDoc)) => {
    setDocRaw(next);
    setDirty(true);
  };

  // Work in progress is kept in this browser (like Print Studio) until saved.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftKey(postId));
      if (raw) {
        const d = normalizeCanvas(JSON.parse(raw));
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (JSON.stringify(d) !== JSON.stringify(normalizeCanvas(initial))) setRestore(d);
      }
    } catch {
      /* ignore a broken draft */
    }
  }, [postId, initial]);
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey(postId), JSON.stringify(doc));
      } catch {
        /* storage full: the work stays on screen */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [doc, dirty, postId]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const sections = doc.blocks.filter(isDesign);
  const others = doc.blocks.filter((b) => !isDesign(b));
  const cur = sections.find((s) => s.id === curId) ?? sections[0] ?? null;
  const curIdx = cur ? sections.indexOf(cur) : -1;
  // D293: the preview waits until typing pauses, so the header/footer no longer flicker on every key.
  const [previewDoc, setPreviewDoc] = useState(doc);
  useEffect(() => {
    const t = window.setTimeout(() => setPreviewDoc(doc), 700);
    return () => window.clearTimeout(t);
  }, [doc]);
  const html = useMemo(() => renderCanvasEmail(previewDoc, { ...renderOpts, pendingDesigns: true }), [previewDoc, renderOpts]);

  const update = (b: DesignBlock) => setDoc((d) => ({ ...d, blocks: d.blocks.map((x) => (x.id === b.id ? b : x)) }));
  const set = (patch: Partial<DesignBlock>) => cur && update({ ...cur, ...patch });

  function addSection(copy: boolean) {
    const base = blankBlock("design") as DesignBlock;
    const nb: DesignBlock = copy && cur ? { ...cur, id: newBlockId("design") } : base;
    const at = cur ? doc.blocks.indexOf(cur) + 1 : doc.blocks.length;
    const blocks = [...doc.blocks];
    blocks.splice(at, 0, nb);
    setDoc({ ...doc, blocks });
    setCurId(nb.id);
  }
  function moveSection(dir: -1 | 1) {
    if (!cur) return;
    const other = sections[curIdx + dir];
    if (!other) return;
    const a = doc.blocks.indexOf(cur);
    const b = doc.blocks.indexOf(other);
    const blocks = [...doc.blocks];
    [blocks[a], blocks[b]] = [blocks[b], blocks[a]];
    setDoc({ ...doc, blocks });
  }
  function deleteSection() {
    if (!cur || !window.confirm(`Delete section ${curIdx + 1}?`)) return;
    setDoc({ ...doc, blocks: doc.blocks.filter((b) => b.id !== cur.id) });
    setCurId(sections[Math.max(0, curIdx - 1)]?.id === cur.id ? null : (sections[Math.max(0, curIdx - 1)]?.id ?? null));
  }

  const run = async (fn: () => Promise<void>) => {
    if (pending) return;
    setPending(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Something went wrong." });
    } finally {
      setPending(false);
    }
  };
  // D295: the message shows next to the button that was pressed (it used to show only at the top).
  const msgEl = msg ? <p role="status" className={`mt-2 text-xs ${msg.tone === "ok" ? "text-[var(--admin-accent)]" : "text-[var(--admin-orange)]"}`}>{msg.text}</p> : null;

  const save = () =>
    run(async () => {
      const r = await saveCanvasAction(postId, doc);
      if (!r.ok) throw new Error(r.error);
      setDocRaw(r.doc);
      setDirty(false);
      try {
        window.localStorage.removeItem(draftKey(postId));
      } catch {
        /* ignore */
      }
      setMsg({ tone: "ok", text: `Saved.${r.approvalVoided ? " The approval was cleared because the newsletter changed." : ""}${r.notice ? ` ${r.notice}` : ""}` });
    });

  const sendTest = () =>
    run(async () => {
      const r = await testSendCanvasAction(postId, doc, testTo);
      if (!r.ok) throw new Error(r.error);
      setMsg({ tone: "ok", text: `Test sent to ${testTo}. Read it on a phone.` });
    });

  /** Let the recorder paint (fonts, picture, smoke). */
  const settle = async (ms: number) => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (document.fonts?.ready) await document.fonts.ready;
    if (ms) await new Promise((r) => window.setTimeout(r, ms));
  };
  const node = () => {
    const n = holder.current?.firstElementChild as HTMLElement | null;
    if (!n) throw new Error("Couldn't prepare the picture. Try again.");
    return n;
  };

  const makePicture = () =>
    run(async () => {
      if (!cur) return;
      const b = cur;
      setRec({ design: stillDesign(b.design), image: b.image, label: "Drawing the picture…" });
      try {
        await settle(600);
        const { domToBlob } = await import("modern-screenshot");
        const plan = exportPlan(b.design, { w: STILL_W, h: 0, label: "email" });
        const blob = await domToBlob(node(), { width: plan.renderW, height: plan.renderH, scale: plan.scale, backgroundColor: "#000000", type: "image/png", timeout: 20000 });
        if (!blob?.size) throw new Error("The picture came out empty. Try again.");
        const fd = new FormData();
        fd.set("file", new File([blob], "design.png", { type: "image/png" }));
        fd.set("title", b.alt || postTitle);
        fd.set("blockId", b.id);
        const r = await saveDesignPictureAction(fd);
        if (!r.ok) throw new Error(r.error);
        update({ ...b, src: r.src, w: r.w, h: r.h, hash: designHash(b), alt: b.alt || postTitle });
        setMsg({ tone: "ok", text: `Picture made (${r.w}×${r.h}, ${Math.round(r.bytes / 1024)} KB). Press Save to keep it.` });
      } finally {
        setRec(null);
      }
    });

  /** Film the section (smoke, entrances, animations) and join the frames into a GIF. */
  const makeGif = () =>
    run(async () => {
      if (!cur) return;
      const b = cur;
      setRec({ design: { ...b.design, enabled: true }, image: b.image, label: `Filming ${secs} seconds of motion…` });
      try {
        await settle(150);
        const { domToBlob } = await import("modern-screenshot");
        const n = node();
        const gp = exportPlan(b.design, { w: DESIGN_GIF_W, h: 0, label: "email" });
        const want = DESIGN_REC_MAX_FRAMES - 1;
        const step = (secs * 1000) / want;
        const frames: Blob[] = [];
        const delays: number[] = [];
        const t0 = performance.now();
        let last = t0;
        for (let i = 0; i < want && performance.now() - t0 < secs * 1000 + 4000; i++) {
          const blob = await domToBlob(n, { width: gp.renderW, height: gp.renderH, scale: gp.scale, backgroundColor: "#000000", type: "image/jpeg", quality: 0.9, timeout: 15000 });
          if (!blob?.size) throw new Error("A frame came out empty. Try again.");
          frames.push(blob);
          const wait = last + step - performance.now();
          if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));
          const now = performance.now();
          delays.push(Math.round(now - last));
          last = now;
        }
        if (frames.length < 2) throw new Error("Not enough frames were filmed. Try again.");
        // Outlook for Windows shows only the first frame: lead with the finished look.
        const ordered = [frames[frames.length - 1], ...frames];
        const timing = [1500, ...delays];
        const fd = new FormData();
        ordered.forEach((f, i) => fd.set(`frame${i}`, new File([f], `frame${i}.jpg`, { type: "image/jpeg" })));
        fd.set("delays", JSON.stringify(timing));
        fd.set("mode", "rec");
        fd.set("title", b.alt || postTitle);
        fd.set("blockId", b.id);
        const r = await saveDesignGifAction(fd);
        if (!r.ok) throw new Error(r.error);
        update({ ...b, src: r.src, w: r.w, h: r.h, hash: designHash(b), alt: b.alt || postTitle });
        setMsg({ tone: "ok", text: `Moving picture made (${r.frames} frames, ${Math.round(r.bytes / 1024)} KB). Outlook for Windows shows the first frame only. Press Save to keep it.` });
      } finally {
        setRec(null);
      }
    });

  const stale = cur ? designStale(cur) : false;
  const curIssues = cur ? designIssues(cur) : [];
  const heightPx = cur ? emailHeightOf(cur.design) : 300;

  return (
    <div className="space-y-4">
      {restore ? (
        <div className={`${CARD} border-[var(--admin-gold)] text-sm`}>
          This browser has unsaved changes to this newsletter.{" "}
          <Button type="button" size="sm" onClick={() => { setDoc(restore); setCurId(restore.blocks.find(isDesign)?.id ?? null); setRestore(null); }}>Bring them back</Button>{" "}
          <Button type="button" size="sm" variant="neutral" onClick={() => { window.localStorage.removeItem(draftKey(postId)); setRestore(null); }}>Throw them away</Button>
        </div>
      ) : null}

      <section className={CARD}>
        <div className="mb-2 text-sm font-semibold">1. Which newsletter?</div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-white/70">
            Newsletter
            <select aria-label="Newsletter" className={`${input} ml-2 max-w-[22rem]`} value={postId} onChange={(e) => { if (!dirty || window.confirm("Leave without saving?")) router.push(`/admin/newsletter?id=${e.target.value}`); }}>
              {issues.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title} ({n.status})
                </option>
              ))}
            </select>
          </label>
          <Button type="button" size="sm" variant="save" className="ml-auto" disabled={pending || !dirty} onClick={save}>
            {dirty ? "Save newsletter" : "Saved"}
          </Button>
        </div>
        {msgEl}
      </section>

      <section className={`${CARD} grid gap-3 text-xs sm:grid-cols-2`}>
        <div className="space-y-2">
          <div className="text-sm font-semibold">2. Your issue: what members see in their inbox</div>
          <p className="text-white/60">
            Before anyone opens the email, their inbox shows just two lines from you: the <b>subject line</b> (bold) and the <b>preview text</b> (the grey line after it). These two lines decide whether people open it. They are not shown inside the email itself, so the preview in step 5 does not change when you type here.
          </p>
          <label className="block text-white/70">
            Subject line <span className="text-white/45">({doc.subject.length} characters; phones show about 40)</span>
            <input aria-label="Subject line" className={`${input} mt-1 w-full`} maxLength={150} value={doc.subject} onChange={(e) => setDoc((d) => ({ ...d, subject: e.target.value }))} />
          </label>
          <label className="block text-white/70">
            Preview text <span className="text-white/45">({doc.preheader.length} characters; inboxes show about 40 to 90)</span>
            <input aria-label="Preview text" className={`${input} mt-1 w-full`} maxLength={150} value={doc.preheader} onChange={(e) => setDoc((d) => ({ ...d, preheader: e.target.value }))} placeholder="Fresh drops, new vendors and this week's deals" />
          </label>
          <div className="rounded-md border border-white/10 bg-white p-2 text-[0.8rem] text-neutral-900" aria-label="How it looks in an inbox">
            <div className="mb-1 text-[0.65rem] uppercase tracking-wide text-neutral-500">Inbox example</div>
            <div className="flex items-baseline gap-2">
              <span className="shrink-0 font-bold">Greenway Marijuana</span>
              <span className="ml-auto shrink-0 text-[0.7rem] text-neutral-500">9:41 AM</span>
            </div>
            <div className="truncate font-semibold">{doc.subject || "Your subject line"}</div>
            <div className="truncate text-neutral-500">{doc.preheader || "Your preview text shows here. Leave it blank and inboxes grab the first words of the email instead."}</div>
          </div>
          <label className="flex items-center gap-2 text-white/70">
            <input type="checkbox" checked={doc.theme === "light"} onChange={(e) => setDoc((d) => ({ ...d, theme: e.target.checked ? "light" : "dark" }))} className="h-4 w-4 accent-[var(--admin-accent)]" />
            Light look (off = dark)
          </label>
          <p className="text-white/60">The shared header and footer (logo, issue date, social icons, the four warnings and unsubscribe) are added to every newsletter by themselves. Change them in the Header &amp; footer tab.</p>
        </div>
        {cur ? (
          <div>
            <div className="mb-1 text-sm font-semibold">Background picture (section {curIdx + 1})</div>
            <ContentImageField value={cur.image} onChange={(image) => set({ image })} mediaChoices={mediaChoices} />
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="block text-white/70">
                Describe the picture (alt text)
                <Input value={cur.alt} onChange={(e) => set({ alt: e.target.value })} placeholder="Greenway weekly: fresh drops and deals" />
              </label>
              <label className="block text-white/70">
                Link when tapped
                <Input value={cur.href} onChange={(e) => set({ href: e.target.value })} placeholder="https://www.greenwaymarijuana.com/menu" />
              </label>
            </div>
          </div>
        ) : null}
      </section>

      <section className={`${CARD} !p-2`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-sm font-semibold">3. Design it</div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-xs text-white/60">Sections:</span>
            {sections.map((s, i) => (
              <button key={s.id} type="button" onClick={() => setCurId(s.id)} className={`${chip} ${s.id === cur?.id ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] font-bold text-black" : "border-white/20 text-white/80"}`}>
                {i + 1}
              </button>
            ))}
            <button type="button" className={`${chip} border-white/20 text-white/80`} onClick={() => addSection(false)}>+ Blank section</button>
            {cur ? (
              <>
                <button type="button" className={`${chip} border-white/20 text-white/80`} onClick={() => addSection(true)}>⧉ Duplicate</button>
                <button type="button" aria-label="Move section up" disabled={curIdx === 0} className={`${chip} border-white/20 text-white/80 disabled:opacity-40`} onClick={() => moveSection(-1)}>◀</button>
                <button type="button" aria-label="Move section down" disabled={curIdx === sections.length - 1} className={`${chip} border-white/20 text-white/80 disabled:opacity-40`} onClick={() => moveSection(1)}>▶</button>
                <button type="button" className={`${chip} border-red-400/40 text-red-300`} onClick={deleteSection}>Delete section</button>
              </>
            ) : null}
          </div>
        </div>
        {others.length ? (
          <p className="mb-2 px-1 text-xs text-white/60">
            This newsletter also has {others.length} classic section{others.length === 1 ? "" : "s"} (from the old editor). They stay in the email; edit them in the <a className="text-[var(--admin-accent)] underline" href={`/admin/newsletter/canvas/${postId}`}>classic editor</a>.
          </p>
        ) : null}
        {cur ? (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
              <span className="text-xs text-white/60" title="Every section is the same width (600 px, the email column). Pick how tall this one is.">Height (all sections are 600 wide):</span>
              {EMAIL_DESIGN_SHAPES.map((s) => (
                <button key={s.id} type="button" title={s.note} onClick={() => set({ design: reshapeEmailDesign(cur.design, s.id) })} className={`rounded-full px-3 py-1 text-[0.68rem] font-bold ${heightPx === EMAIL_SHAPE_HEIGHT[s.id] ? "bg-[var(--admin-accent)] text-black" : "bg-[var(--admin-surface-2)] text-[var(--admin-text-muted)]"}`}>
                  {s.label} · {EMAIL_SHAPE_HEIGHT[s.id]}
                </button>
              ))}
              <CustomHeight key={`${cur.id}:${heightPx}`} value={heightPx} onSet={(h) => set({ design: resizeEmailDesign(cur.design, h) })} />
              <label className="ml-2 flex items-center gap-1 text-xs text-white/60">
                <input type="checkbox" checked={cur.bleed} onChange={(e) => set({ bleed: e.target.checked })} className="h-4 w-4 accent-[var(--admin-accent)]" />
                Edge to edge
              </label>
            </div>
            <div className="mb-3 px-1">
              <BrandBannersRow design={cur.design} imageSrc={cur.image} onPick={(d) => set({ design: { ...d, enabled: true } })} />
            </div>
            <BannerStudio
              key={cur.id}
              design={cur.design}
              onChange={(d) => set({ design: { ...d, enabled: true } })}
              legacy={{}}
              imageSrc={cur.image}
              imageAlt={cur.alt}
              posts={[]}
              mediaChoices={mediaChoices}
              onBackground={(url) => set({ image: url })}
              workspace
              tools={<span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/80" title="The size of this section in the email">600 × {heightPx} px</span>}
            />
          </>
        ) : (
          <p className="px-1 py-6 text-sm text-[var(--admin-text-muted)]">No sections yet. Press + Blank section to start designing.</p>
        )}
      </section>

      {cur ? (
        <section className={CARD}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="text-sm font-semibold">4. Make it email-ready (section {curIdx + 1})</div>
            {!cur.src ? <Badge tone="danger">no picture yet</Badge> : stale ? <Badge tone="danger">out of date</Badge> : <Badge tone="green">up to date</Badge>}
          </div>
          <p className="mb-2 text-xs text-white/60">Email can&apos;t play the studio&apos;s live effects, so each section goes out as a picture. Make picture = a sharp still. Make it move = the studio films the section (smoke, fog, entrances, animations) and turns it into a looping GIF.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="save" disabled={pending} onClick={makePicture}>Make picture (still)</Button>
            <Button type="button" size="sm" variant="confirm" disabled={pending} onClick={makeGif}>Make it move (GIF)</Button>
            {pending ? <span className="text-xs text-white/60">Working…</span> : null}
            <label className="text-xs text-white/70">
              Film for
              <select aria-label="GIF length" className={`${input} ml-1`} value={secs} onChange={(e) => setSecs(Number(e.target.value) as (typeof SECONDS)[number])}>
                {SECONDS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
              </select>
            </label>
          </div>
          {msgEl}
          {cur.src ? <img src={cur.src} alt={cur.alt} className="mt-2 w-full max-w-[600px] rounded" /> : null}
          {stale ? <p className="mt-1 text-[11px] text-[var(--admin-gold)]">The design changed after the picture was made. Make it again before sending.</p> : null}
          {curIssues.length ? (
            <ul className="mt-2 space-y-0.5 text-[11px]">
              {curIssues.map((i, k) => <li key={k} className={i.level === "must-fix" ? "text-[var(--admin-orange)]" : "text-[var(--admin-text-muted)]"}>{i.level === "must-fix" ? "Must fix: " : "Heads-up: "}{i.text}</li>)}
            </ul>
          ) : null}
        </section>
      ) : null}

      <section className={CARD}>
        <div className="mb-2 text-sm font-semibold">5. Preview, test and send</div>
        <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
          <iframe title="Email preview" srcDoc={html} className="h-[70vh] w-full rounded border border-white/10 bg-white" sandbox="" />
          <div className="space-y-2 text-xs">
            <p className="text-white/60">This is what members get, with the shared header and footer.</p>
            <p className="text-white/60">Email apps can&apos;t run the live designer, so each design section goes into the email as a picture. After you change a design, press <b>Make picture</b> (or <b>Make it move</b>) in step 4, then it shows here. Until then a dashed placeholder marks where it will go.</p>
            <Button type="button" size="sm" variant="save" disabled={pending || !dirty} onClick={save}>{dirty ? "Save newsletter" : "Saved"}</Button>
            <label className="block text-white/70">
              Send a test to
              <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" />
            </label>
            <Button type="button" size="sm" variant="neutral" disabled={pending || !testTo} onClick={sendTest}>Send test</Button>
            {msgEl}
            <p className="text-white/60">When it looks right, open the Send Center tab to get it approved and sent.</p>
            <Button href={`/admin/newsletter/send?selected=${postId}`} size="sm" variant="neutral">Open Send Center</Button>
          </div>
        </div>
      </section>

      {/* The recorder: the section drawn at email width while it is filmed. */}
      {rec ? (
        <div role="dialog" aria-modal="true" aria-label="Making the picture" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4">
          <p className="text-sm font-semibold text-white">{rec.label} Keep this tab open.</p>
          <RecView design={rec.design}>
            <div ref={holder} style={{ width: exportPlan(rec.design).renderW }}>
              <DesignedBanner design={rec.design} imageSrc={rec.image} imageAlt="" legacy={{}} frameClassName="" priority capture />
            </div>
          </RecView>
        </div>
      ) : null}
    </div>
  );
}

/** D293: type any height (px at 600 wide); applied on Enter or when you leave the box. */
function CustomHeight({ value, onSet }: { value: number; onSet: (h: number) => void }) {
  const [v, setV] = useState(String(value));
  const apply = () => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n <= 0) return setV(String(value));
    const h = Math.min(EMAIL_HEIGHT_MAX, Math.max(EMAIL_HEIGHT_MIN, n));
    setV(String(h));
    if (h !== value) onSet(h);
  };
  return (
    <label className="ml-1 flex items-center gap-1 text-xs text-white/60" title={`Custom height, ${EMAIL_HEIGHT_MIN} to ${EMAIL_HEIGHT_MAX} px. Press Enter to apply.`}>
      Custom
      <input
        aria-label="Custom height in px"
        type="number"
        min={EMAIL_HEIGHT_MIN}
        max={EMAIL_HEIGHT_MAX}
        className={`${input} w-20 !py-0.5`}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
        }}
      />
      px
    </label>
  );
}

/** D296: shows the full-size recorder copy shrunk to fit the screen (the copy itself stays full size). */
function RecView({ design, children }: { design: DesignBlock["design"]; children: React.ReactNode }) {
  const { renderW, renderH } = exportPlan(design);
  const k = Math.min(1, 900 / renderW);
  return (
    <div style={{ width: renderW * k, height: renderH * k, overflow: "hidden" }}>
      <div style={{ width: renderW, transform: `scale(${k})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
