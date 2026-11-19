/**
 * Browser half of the Window Care Assessment tool.
 *
 * It imports the SAME pure modules the Worker uses for the recommendation
 * logic, the plan labels and the clipboard text. That is the point: the owner
 * ticks a service on screen and the server derives the report, the email and
 * the Zolato payload from the same evaluate() call, so there is no second
 * implementation to drift.
 *
 * AUTOSAVE. Every change writes to localStorage immediately and schedules a
 * save to the Worker. A dropped signal in someone's back garden loses nothing,
 * and the status bar always says which of the two has the current version.
 *
 * NO PRICES anywhere in this file.
 */
import { CONSENT_TEXT, CONSENT_VERSION } from "@/content/copy/consent";
import { PHOTO_MAX_EDGE } from "@/lib/wca/config";
import { evaluate, PLAN_NOTE, type Recommendation } from "@/lib/wca/recommend";
import {
  ALL_AREAS,
  AREA_LABEL,
  EMPTY_CHOICES,
  EMPTY_COUNTS,
  emptyScores,
  type Assessment,
  type AreaKey,
  type PlanKey,
  type Rating,
  type Stories,
} from "@/lib/wca/types";
import { copyForZolato } from "@/lib/wca/view";

/* ------------------------------------------------------------- the gate -- */

const gate = document.getElementById("gate");
if (gate) {
  const pin = document.getElementById("pin") as HTMLInputElement;
  const btn = document.getElementById("unlock") as HTMLButtonElement;
  const err = document.getElementById("gate-err") as HTMLElement;
  const submit = async () => {
    err.hidden = true;
    btn.disabled = true;
    const res = await fetch("/tools/wca/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: pin.value }),
    });
    btn.disabled = false;
    if (res.ok) {
      // A full reload, so the page renders the tool server side rather than
      // the gate trying to build it.
      location.reload();
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    err.textContent =
      body.error === "locked"
        ? "Too many tries. Locked for fifteen minutes."
        : body.error === "not_configured"
          ? "The PIN is not set on this Worker yet."
          : "That PIN is not right.";
    err.hidden = false;
    pin.select();
  };
  btn.addEventListener("click", submit);
  pin.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });
}

/* ------------------------------------------------------------- the tool -- */

const tool = document.getElementById("tool");
if (tool) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const DRAFT_KEY = "wca:draft";

  const blank = (): Assessment => ({
    version: 1,
    id: "",
    status: "draft",
    customer: { name: "", email: "", phone: "", address: "", stories: 1 },
    assessedOn: new Date().toISOString().slice(0, 10),
    consent: { checked: false, at: null, version: CONSENT_VERSION, text: CONSENT_TEXT },
    counts: { ...EMPTY_COUNTS },
    scores: emptyScores(),
    photos: [],
    choices: { ...EMPTY_CHOICES },
    selected: [],
    whyOverrides: {},
    plan: "window_2",
    previousAssessmentId: null,
    previousScores: null,
    changeLog: [],
    sentAt: null,
    createdAt: "",
    updatedAt: "",
  });

  let state: Assessment = blank();
  let reportUrl = "";
  let serverStatus: string = "draft";
  let syncStatus = "not_sent";
  let syncError: string | null = null;
  let pendingArea: AreaKey | null = null;
  /** A re-score inherits the Zolato customer, so the new card lands on the
   *  same customer page instead of creating a second record for them. */
  let carriedCustomerId: string | null = null;
  /** Set once the owner has chosen to edit a report that was already sent. */
  let unlockedForEdit = false;

  const saveState = $("save-state");
  const syncLine = $("sync-state");
  const finishErr = $<HTMLElement>("finish-err");

  const setSaved = (text: string, kind: "ok" | "bad" | "" = "") => {
    saveState.textContent = text;
    saveState.className = kind;
  };

  const showErr = (message: string) => {
    finishErr.textContent = message;
    finishErr.hidden = false;
  };
  const clearErr = () => {
    finishErr.hidden = true;
  };

  /* ---------------------------------------------------------- persistence */

  let saveTimer: number | undefined;
  let saving = false;
  let dirtyAgain = false;

  const stash = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
    } catch {
      // Private mode, or a full quota. The server save is the real record.
    }
  };

  /** Push to the Worker. Returns false when it did not land. */
  async function save(opts: { unlock?: boolean } = {}): Promise<boolean> {
    if (!state.customer.name.trim()) {
      setSaved("Not saved yet: a name is needed");
      return false;
    }
    if (!state.customer.email.trim() && !state.customer.phone.trim()) {
      setSaved("Not saved yet: an email or a phone is needed");
      return false;
    }
    if (saving) {
      dirtyAgain = true;
      return false;
    }
    saving = true;
    setSaved("Saving");
    try {
      const res = await fetch("/tools/wca/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assessment: state,
          unlock: opts.unlock ?? unlockedForEdit,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        reportUrl?: string;
        status?: string;
        error?: string;
        savedAt?: string;
      };
      if (!res.ok || !body.ok) {
        if (body.error === "locked") {
          setSaved("Sent and locked. Use Edit after sending.", "bad");
        } else {
          setSaved(`Not saved: ${body.error ?? res.status}`, "bad");
        }
        return false;
      }
      state.id = body.id ?? state.id;
      reportUrl = body.reportUrl ?? reportUrl;
      serverStatus = body.status ?? serverStatus;
      $("aid").textContent = state.id;
      renderReportLink();
      setSaved(`Saved ${new Date(body.savedAt ?? Date.now()).toLocaleTimeString()}`, "ok");
      if (carriedCustomerId) {
        // First save of a re-score: hand the known customer id over so the new
        // card files against the same customer without another lookup.
        const customerId = carriedCustomerId;
        carriedCustomerId = null;
        void fetch("/tools/wca/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: state.id, customerId }),
        });
      }
      return true;
    } catch {
      setSaved("Not saved yet: no connection", "bad");
      return false;
    } finally {
      saving = false;
      if (dirtyAgain) {
        dirtyAgain = false;
        schedule();
      }
    }
  }

  function schedule() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void save(), 1200);
  }

  /** Every mutation goes through here: stash now, sync shortly. */
  function touch(rerender = false) {
    state.updatedAt = new Date().toISOString();
    stash();
    setSaved("Not saved yet");
    schedule();
    if (rerender) renderServices();
  }

  /** Photos need a row in the database to hang off, so force a save first. */
  async function ensureSaved(): Promise<boolean> {
    window.clearTimeout(saveTimer);
    return state.id ? true : await save();
  }

  /* --------------------------------------------------------------- render */

  function renderReportLink() {
    const el = $("report-link");
    if (!reportUrl) {
      el.textContent = "The report link appears once the assessment is saved.";
      return;
    }
    el.textContent =
      serverStatus === "link_off"
        ? `Report link is OFF: ${reportUrl}`
        : `Report link: ${reportUrl}`;
    ($("btn-unlock") as HTMLButtonElement).hidden = serverStatus !== "sent";
  }

  function renderSync() {
    syncLine.textContent =
      syncStatus === "synced"
        ? "In Zolato"
        : syncStatus === "failed"
          ? `Sync failed: ${syncError ?? "unknown"}`
          : "Zolato: not sent yet";
    syncLine.className = syncStatus === "synced" ? "ok" : syncStatus === "failed" ? "bad" : "muted";
  }

  function currentEvaluation() {
    return evaluate(state.counts, state.scores, state.choices, state.customer.stories);
  }

  function renderServices() {
    const { recommendations, advisories, plan } = currentEvaluation();
    const list = $("svc-list");
    list.innerHTML = "";

    // A service that is no longer recommended cannot stay ticked: the scores
    // moved on and the report would otherwise carry a reason that is gone.
    const live = new Set(recommendations.map((r) => r.key));
    state.selected = state.selected.filter((k) => live.has(k));

    for (const r of recommendations) {
      list.appendChild(serviceRow(r));
    }

    const adv = $("advisories");
    adv.innerHTML = "";
    for (const a of advisories) {
      const div = document.createElement("div");
      div.className = "advisory";
      div.textContent = `${AREA_LABEL[a.area]}: ${a.text}`;
      adv.appendChild(div);
    }

    // The plan select follows the scores until the owner overrides it.
    const planSel = $<HTMLSelectElement>("plan");
    if (!planTouched) {
      state.plan = plan;
      planSel.value = plan;
    }
    $("plan-note").textContent = PLAN_NOTE;
  }

  function serviceRow(r: Recommendation): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "svc";

    const top = document.createElement("div");
    top.className = "top";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = state.selected.includes(r.key);
    cb.disabled = Boolean(r.blockedBy);
    cb.setAttribute("aria-label", r.name);
    cb.addEventListener("change", () => {
      state.selected = cb.checked
        ? [...new Set([...state.selected, r.key])]
        : state.selected.filter((k) => k !== r.key);
      touch();
    });

    const body = document.createElement("div");
    body.style.flex = "1";
    const nm = document.createElement("div");
    nm.className = "nm";
    nm.textContent = r.name;
    const sku = document.createElement("div");
    sku.className = "sku";
    sku.textContent = r.sku ?? (r.skuNote ?? "");
    body.append(nm, sku);

    if (r.blockedBy) {
      const b = document.createElement("div");
      b.className = "blocked";
      b.textContent = `Needs: ${r.blockedBy}`;
      body.appendChild(b);
    }

    top.append(cb, body);

    if (r.quantity === null) {
      const qty = document.createElement("input");
      qty.type = "number";
      qty.className = "qty";
      qty.min = "0";
      qty.placeholder = "Qty";
      qty.setAttribute("aria-label", `${r.name} quantity`);
      const field: "hardWaterQty" | "roofSqFt" | "rescreenQty" =
        r.key === "roof-wash" ? "roofSqFt" : r.key === "rescreen" ? "rescreenQty" : "hardWaterQty";
      qty.value = state.choices[field] == null ? "" : String(state.choices[field]);
      qty.addEventListener("input", () => {
        state.choices[field] = qty.value === "" ? null : Number(qty.value);
        touch();
        syncOptionInputs();
      });
      top.appendChild(qty);
    }

    wrap.appendChild(top);

    const why = document.createElement("textarea");
    why.value = state.whyOverrides[r.key] ?? r.why;
    why.setAttribute("aria-label", `Why: ${r.name}`);
    why.addEventListener("input", () => {
      state.whyOverrides[r.key] = why.value;
      touch();
    });
    wrap.appendChild(why);

    return wrap;
  }

  function renderThumbs(area: AreaKey) {
    const host = document.querySelector<HTMLElement>(`[data-thumbs="${area}"]`);
    if (!host) return;
    host.innerHTML = "";
    for (const p of state.photos.filter((x) => x.area === area)) {
      const fig = document.createElement("div");
      fig.className = "thumb";
      const img = document.createElement("img");
      img.src = `/tools/wca/api/photo?a=${encodeURIComponent(state.id)}&p=${encodeURIComponent(p.id)}`;
      img.alt = p.caption || AREA_LABEL[area];
      const cap = document.createElement("input");
      cap.type = "text";
      cap.placeholder = "Caption";
      cap.value = p.caption;
      cap.setAttribute("aria-label", `Caption for ${AREA_LABEL[area]} photo`);
      cap.addEventListener("input", () => {
        p.caption = cap.value;
        touch();
      });
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "rm";
      rm.textContent = "Remove";
      rm.addEventListener("click", () => {
        // The object stays in R2 until retention sweeps it. Removing the
        // reference is what takes it off the report, and keeping the bytes
        // means an accidental tap is recoverable.
        state.photos = state.photos.filter((x) => x.id !== p.id);
        touch();
        renderThumbs(area);
      });
      fig.append(img, cap, rm);
      host.appendChild(fig);
    }
  }

  function renderAll() {
    $<HTMLInputElement>("c-name").value = state.customer.name;
    $<HTMLInputElement>("c-email").value = state.customer.email;
    $<HTMLInputElement>("c-phone").value = state.customer.phone;
    $<HTMLInputElement>("c-address").value = state.customer.address;
    $<HTMLSelectElement>("c-stories").value = String(state.customer.stories);
    $<HTMLInputElement>("c-date").value = state.assessedOn;
    $<HTMLInputElement>("c-consent").checked = state.consent.checked;
    $("aid").textContent = state.id || "not saved yet";

    for (const [k, v] of Object.entries(state.counts)) {
      const out = document.getElementById(`n-${k}`);
      if (out) out.textContent = String(v);
    }
    for (const area of ALL_AREAS) {
      const host = document.querySelector<HTMLElement>(`[data-area="${area}"]`);
      if (!host) continue;
      host.querySelectorAll<HTMLButtonElement>("[data-r]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.r === state.scores[area].rating));
      });
      const note = document.querySelector<HTMLTextAreaElement>(`[data-note="${area}"]`);
      if (note) note.value = state.scores[area].note;
      renderThumbs(area);
    }
    syncOptionInputs();
    $<HTMLSelectElement>("plan").value = state.plan;
    renderServices();
    renderReportLink();
    renderSync();
  }

  function syncOptionInputs() {
    $<HTMLSelectElement>("o-large").value = state.choices.largeVariant;
    $<HTMLSelectElement>("o-xpane").value = state.choices.xpaneVariant;
    $<HTMLSelectElement>("o-walk").value = state.choices.frontWalk;
    $<HTMLInputElement>("o-testspot").checked = state.choices.testSpotDone;
    $<HTMLInputElement>("o-roof").value = state.choices.roofSqFt == null ? "" : String(state.choices.roofSqFt);
    $<HTMLInputElement>("o-hw").value = state.choices.hardWaterQty == null ? "" : String(state.choices.hardWaterQty);
  }

  /* ----------------------------------------------------------- the wiring */

  const bindText = (id: string, set: (v: string) => void) => {
    const el = $<HTMLInputElement>(id);
    el.addEventListener("input", () => {
      set(el.value);
      touch();
    });
  };

  bindText("c-name", (v) => (state.customer.name = v));
  bindText("c-email", (v) => (state.customer.email = v));
  bindText("c-phone", (v) => (state.customer.phone = v));
  bindText("c-address", (v) => (state.customer.address = v));
  bindText("c-date", (v) => (state.assessedOn = v));

  $<HTMLSelectElement>("c-stories").addEventListener("change", (e) => {
    state.customer.stories = Number((e.target as HTMLSelectElement).value) as Stories;
    touch(true);
  });

  $<HTMLInputElement>("c-consent").addEventListener("change", (e) => {
    state.consent.checked = (e.target as HTMLInputElement).checked;
    state.consent.at = state.consent.checked ? new Date().toISOString() : null;
    touch();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.step as keyof typeof state.counts;
      const dir = Number(btn.dataset.dir);
      state.counts[key] = Math.max(0, state.counts[key] + dir);
      const out = document.getElementById(`n-${key}`);
      if (out) out.textContent = String(state.counts[key]);
      touch(true);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-area]").forEach((host) => {
    const area = host.dataset.area as AreaKey;
    host.querySelectorAll<HTMLButtonElement>("[data-r]").forEach((b) => {
      b.addEventListener("click", () => {
        const next = b.dataset.r as Rating;
        // Tapping the chosen rating again clears it, so a mis-tap does not
        // leave a score the owner never meant to give.
        state.scores[area].rating = state.scores[area].rating === next ? null : next;
        host.querySelectorAll<HTMLButtonElement>("[data-r]").forEach((x) => {
          x.setAttribute("aria-pressed", String(x.dataset.r === state.scores[area].rating));
        });
        touch(true);
      });
    });
    const note = host.querySelector<HTMLTextAreaElement>("[data-note]");
    note?.addEventListener("input", () => {
      state.scores[area].note = note.value;
      touch();
    });
    host.querySelector<HTMLButtonElement>("[data-addphoto]")?.addEventListener("click", async () => {
      clearErr();
      if (!(await ensureSaved())) {
        showErr("Save the customer details before adding photos.");
        return;
      }
      pendingArea = area;
      $<HTMLInputElement>("filepick").click();
    });
  });

  for (const [id, apply] of [
    ["o-large", (v: string) => (state.choices.largeVariant = v as "io" | "ext")],
    ["o-xpane", (v: string) => (state.choices.xpaneVariant = v as "io" | "ext")],
    ["o-walk", (v: string) => (state.choices.frontWalk = v as "2car" | "3car")],
  ] as const) {
    $<HTMLSelectElement>(id).addEventListener("change", (e) => {
      apply((e.target as HTMLSelectElement).value);
      touch(true);
    });
  }

  $<HTMLInputElement>("o-testspot").addEventListener("change", (e) => {
    state.choices.testSpotDone = (e.target as HTMLInputElement).checked;
    touch(true);
  });
  $<HTMLInputElement>("o-roof").addEventListener("input", (e) => {
    const v = (e.target as HTMLInputElement).value;
    state.choices.roofSqFt = v === "" ? null : Number(v);
    touch(true);
  });
  $<HTMLInputElement>("o-hw").addEventListener("input", (e) => {
    const v = (e.target as HTMLInputElement).value;
    state.choices.hardWaterQty = v === "" ? null : Number(v);
    touch(true);
  });

  let planTouched = false;
  $<HTMLSelectElement>("plan").addEventListener("change", (e) => {
    state.plan = (e.target as HTMLSelectElement).value as PlanKey;
    planTouched = true;
    touch();
  });

  /* --------------------------------------------------------------- photos */

  /**
   * Downscale before upload, the same way /photo-quote does, with one
   * addition: `imageOrientation: "from-image"` applies the EXIF rotation so a
   * phone photo is not sideways in the report. Re-encoding through a canvas
   * also strips the rest of EXIF, so no GPS tag of a customer's house is ever
   * stored.
   */
  async function shrink(file: File): Promise<Blob> {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
      return blob ?? file;
    } catch {
      return file;
    }
  }

  async function uploadPhoto(area: AreaKey, file: File, attempt = 1): Promise<void> {
    const host = document.querySelector<HTMLElement>(`[data-thumbs="${area}"]`);
    const prog = document.createElement("div");
    prog.className = "thumb prog";
    prog.textContent = attempt > 1 ? `Retrying (${attempt})` : "Uploading";
    host?.appendChild(prog);

    try {
      const blob = await shrink(file);
      const fd = new FormData();
      fd.append("assessment", state.id);
      fd.append("area", area);
      fd.append("file", new File([blob], "photo.jpg", { type: "image/jpeg" }));
      const res = await fetch("/tools/wca/api/photo", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
      prog.remove();
      if (!res.ok || !body.ok || !body.id) {
        if (attempt < 3) return await uploadPhoto(area, file, attempt + 1);
        showErr(`Photo did not upload: ${body.error ?? res.status}. Try again.`);
        return;
      }
      state.photos.push({ id: body.id, area, caption: "" });
      touch();
      renderThumbs(area);
    } catch {
      prog.remove();
      if (attempt < 3) return await uploadPhoto(area, file, attempt + 1);
      showErr("Photo did not upload. Check the signal and try again.");
    }
  }

  $<HTMLInputElement>("filepick").addEventListener("change", async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !pendingArea) return;
    const area = pendingArea;
    pendingArea = null;
    await uploadPhoto(area, file);
  });

  /* ------------------------------------------------------------- dialogue */

  const dlg = $<HTMLDialogElement>("dlg");
  const dlgBody = $("dlg-body");
  $("dlg-close").addEventListener("click", () => dlg.close());
  const openDialog = (build: (host: HTMLElement) => void) => {
    dlgBody.innerHTML = "";
    build(dlgBody);
    dlg.showModal();
  };

  /* -------------------------------------------------------------- actions */

  $("btn-preview").addEventListener("click", async () => {
    clearErr();
    if (!(await ensureSaved())) return;
    const res = await fetch(`/tools/wca/api/send?id=${encodeURIComponent(state.id)}`);
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      to?: string;
      bcc?: string | null;
      email?: { subject: string; text: string };
      error?: string;
    };
    if (!body.ok || !body.email) return showErr(`Preview failed: ${body.error ?? res.status}`);
    openDialog((host) => {
      const h = document.createElement("h3");
      h.textContent = "Email preview";
      const meta = document.createElement("p");
      meta.className = "muted";
      meta.textContent = `To: ${body.to || "no email on file"}   Bcc: ${body.bcc ?? "none"}`;
      const sub = document.createElement("p");
      sub.innerHTML = `<b>Subject:</b> ${body.email!.subject}`;
      const pre = document.createElement("pre");
      pre.textContent = body.email!.text;
      host.append(h, meta, sub, pre);
    });
  });

  $("btn-send").addEventListener("click", async () => {
    clearErr();
    if (!state.customer.email.trim()) return showErr("Send needs an email address.");
    if (!state.consent.checked) return showErr("Send needs the consent box ticked.");
    if (!(await ensureSaved())) return;

    const btn = $<HTMLButtonElement>("btn-send");
    btn.disabled = true;
    btn.textContent = "Sending";
    const res = await fetch("/tools/wca/api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: state.id }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      detail?: string;
      sync?: { ok?: boolean; status?: string; error?: string; needsPick?: { id: string; name: string }[] };
    };
    btn.disabled = false;
    btn.textContent = "Send report";

    if (!body.ok) {
      return showErr(
        body.error === "no_email"
          ? "Send needs an email address."
          : body.error === "no_consent"
            ? "Send needs the consent box ticked."
            : body.error === "email_not_configured"
              ? "RESEND_API_KEY is not set on this Worker."
              : `Send failed: ${body.detail ?? body.error ?? res.status}`,
      );
    }

    serverStatus = "sent";
    // Mark the local copy too. Without this the boot guard below sees a
    // draft and restores this customer onto the screen at the next house.
    state.status = "sent";
    stash();
    unlockedForEdit = false;
    setSaved("Sent and locked", "ok");
    renderReportLink();
    applySync(body.sync);
  });

  function applySync(sync?: { ok?: boolean; status?: string; error?: string; needsPick?: { id: string; name: string }[] } | null) {
    if (!sync) return;
    if (sync.needsPick?.length) {
      // Zolato found several customers and guessed nothing, which is the right
      // behaviour. The owner is the only one who can say which is which.
      openDialog((host) => {
        const h = document.createElement("h3");
        h.textContent = "Which customer is this?";
        host.append(h);
        for (const c of sync.needsPick!) {
          const b = document.createElement("button");
          b.className = "btn alt";
          b.type = "button";
          b.style.display = "block";
          b.style.width = "100%";
          b.style.marginTop = "0.4rem";
          b.textContent = `${c.name} (${c.id})`;
          b.addEventListener("click", async () => {
            dlg.close();
            await runSync(c.id);
          });
          host.appendChild(b);
        }
      });
      return;
    }
    syncStatus = sync.status ?? syncStatus;
    syncError = sync.error ?? null;
    renderSync();
  }

  async function runSync(customerId?: string) {
    clearErr();
    if (!(await ensureSaved())) return;
    syncLine.textContent = "Zolato: syncing";
    const res = await fetch("/tools/wca/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: state.id, customerId }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      sync?: Parameters<typeof applySync>[0];
    };
    if (body.sync) applySync(body.sync);
    else {
      syncStatus = "failed";
      syncError = body.error ?? String(res.status);
      renderSync();
    }
  }

  $("btn-sync").addEventListener("click", () => void runSync());

  $("btn-sms").addEventListener("click", async () => {
    clearErr();
    if (!state.customer.phone.trim()) return showErr("Text needs a phone number.");
    if (!state.consent.checked) return showErr("Text needs the consent box ticked.");
    if (!(await ensureSaved())) return;
    const text = `Hi ${state.customer.name.split(/\s+/)[0]}, your Window Care Report from Monarch Pro Wash: ${reportUrl}`;
    location.href = `sms:${state.customer.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(text)}`;
  });

  $("btn-copy").addEventListener("click", async () => {
    clearErr();
    if (!(await ensureSaved())) return;
    const text = copyForZolato(state, reportUrl);
    try {
      await navigator.clipboard.writeText(text);
      setSaved("Copied for Zolato", "ok");
    } catch {
      // Clipboard needs a secure context and a user gesture, and gets refused
      // often enough on mobile that a visible fallback is not optional.
      openDialog((host) => {
        const h = document.createElement("h3");
        h.textContent = "Copy this";
        const pre = document.createElement("pre");
        pre.textContent = text;
        host.append(h, pre);
      });
    }
  });

  $("btn-estimate").addEventListener("click", async () => {
    clearErr();
    if (!(await ensureSaved())) return;
    const res = await fetch(`/tools/wca/api/estimate?id=${encodeURIComponent(state.id)}`);
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      estimates?: { id: string; number: string; status: string }[];
      error?: string;
    };
    if (!body.ok && !body.estimates) {
      if (body.error === "not_synced") return showErr("Sync to Zolato first, then link the estimate.");
      return showErr(`Could not list estimates: ${body.error ?? res.status}`);
    }
    openDialog((host) => {
      const h = document.createElement("h3");
      h.textContent = "Link a Zolato estimate";
      host.append(h);
      for (const e of body.estimates ?? []) {
        const b = document.createElement("button");
        b.className = "btn alt";
        b.type = "button";
        b.style.display = "block";
        b.style.width = "100%";
        b.style.marginTop = "0.4rem";
        b.textContent = `${e.number} (${e.status})`;
        b.addEventListener("click", () => void linkEstimate(e.number));
        host.appendChild(b);
      }
      const manual = document.createElement("input");
      manual.type = "text";
      manual.placeholder = "Or type an estimate number";
      manual.style.marginTop = "0.8rem";
      const go = document.createElement("button");
      go.className = "btn";
      go.type = "button";
      go.style.marginTop = "0.4rem";
      go.textContent = "Link";
      go.addEventListener("click", () => manual.value.trim() && void linkEstimate(manual.value.trim()));
      host.append(manual, go);
    });
  });

  async function linkEstimate(number: string) {
    dlg.close();
    syncLine.textContent = "Zolato: linking estimate";
    const res = await fetch("/tools/wca/api/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: state.id, estimateNumber: number }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      attached?: number;
      skipped?: number;
      failed?: { url: string; reason: string }[];
      error?: string;
    };
    if (!body.ok) {
      syncStatus = "failed";
      syncError = body.error ?? String(res.status);
      renderSync();
      return showErr(`Estimate link failed: ${body.error ?? res.status}`);
    }
    syncStatus = "synced";
    syncError = null;
    renderSync();
    const failedCount = body.failed?.length ?? 0;
    setSaved(
      `Estimate ${number}: ${body.attached ?? 0} photos attached` +
        (body.skipped ? `, ${body.skipped} already there` : "") +
        (failedCount ? `, ${failedCount} failed` : ""),
      failedCount ? "bad" : "ok",
    );
    if (failedCount) {
      showErr(body.failed!.map((f) => f.reason).join("; "));
    }
  }

  $("btn-unlock").addEventListener("click", async () => {
    clearErr();
    unlockedForEdit = true;
    if (await save({ unlock: true })) {
      setSaved("Open for editing. The report will show Updated.", "ok");
    }
  });

  $("btn-linkoff").addEventListener("click", async () => {
    clearErr();
    if (!state.id) return;
    const turningOff = serverStatus !== "link_off";
    if (turningOff) {
      const ok = confirm(
        "Turn off the report link?\n\nThe customer's link stops working, and so does the link stored on the Zolato assessment card.",
      );
      if (!ok) return;
    }
    const res = await fetch("/tools/wca/api/link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: state.id, on: !turningOff }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; status?: string; error?: string };
    if (!body.ok) return showErr(`Could not change the link: ${body.error ?? res.status}`);
    serverStatus = body.status ?? serverStatus;
    ($("btn-linkoff") as HTMLButtonElement).textContent =
      serverStatus === "link_off" ? "Turn report link back on" : "Turn off report link";
    renderReportLink();
  });

  /* ----------------------------------------------------- past assessments */

  $("open-past").addEventListener("click", () => {
    openDialog((host) => {
      const h = document.createElement("h3");
      h.textContent = "Open past assessment";
      const q = document.createElement("input");
      q.type = "text";
      q.placeholder = "Id, name, email or phone";
      const out = document.createElement("ul");
      out.className = "results";
      host.append(h, q, out);
      q.focus();

      let t: number | undefined;
      q.addEventListener("input", () => {
        window.clearTimeout(t);
        t = window.setTimeout(async () => {
          const res = await fetch(`/tools/wca/api/load?q=${encodeURIComponent(q.value)}`);
          const body = (await res.json().catch(() => ({}))) as {
            results?: { id: string; name: string; address: string | null; assessedOn: string | null }[];
          };
          out.innerHTML = "";
          for (const r of body.results ?? []) {
            const li = document.createElement("li");
            const who = document.createElement("div");
            who.textContent = `${r.name} ${r.address ?? ""}`.trim();
            const meta = document.createElement("div");
            meta.className = "muted";
            meta.textContent = `${r.id} ${r.assessedOn ?? ""}`.trim();
            const open = document.createElement("button");
            open.className = "btn alt";
            open.type = "button";
            open.textContent = "Open";
            open.addEventListener("click", () => void load(r.id, false));
            const re = document.createElement("button");
            re.className = "btn";
            re.type = "button";
            re.style.marginLeft = "0.4rem";
            re.textContent = "Start re-score";
            re.addEventListener("click", () => void load(r.id, true));
            li.append(who, meta, open, re);
            out.appendChild(li);
          }
        }, 300);
      });
    });
  });

  /**
   * Open a saved assessment, or start a re-score from it.
   *
   * A re-score is a NEW assessment, not an edit: new id, new card in Zolato,
   * so the customer's page shows the history. It carries the customer, the
   * counts and the Zolato customer id across, and keeps the previous ratings
   * so the new report can show "Watch to Good". Scores, notes and photos start
   * empty, because copying them forward is how a re-score becomes a rubber
   * stamp.
   */
  async function load(id: string, rescore: boolean) {
    dlg.close();
    const res = await fetch(`/tools/wca/api/load?id=${encodeURIComponent(id)}`);
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      assessment?: Assessment;
      reportUrl?: string;
      row?: {
        status?: string;
        zolato_customer_id?: string | null;
        zolato_sync_status?: string;
        zolato_last_error?: string | null;
      };
      error?: string;
    };
    if (!body.ok || !body.assessment) return showErr(`Could not open ${id}.`);

    if (rescore) {
      const prior = body.assessment;
      const previousScores: Record<string, Rating> = {};
      for (const a of ALL_AREAS) {
        const r = prior.scores[a]?.rating;
        if (r) previousScores[a] = r;
      }
      state = {
        ...blank(),
        customer: { ...prior.customer },
        counts: { ...prior.counts },
        previousAssessmentId: prior.id,
        previousScores,
      };
      carriedCustomerId = body.row?.zolato_customer_id ?? null;
      reportUrl = "";
      serverStatus = "draft";
      syncStatus = "not_sent";
      syncError = null;
      planTouched = false;
      unlockedForEdit = false;
      setSaved("Re-score started. Not saved yet");
    } else {
      state = body.assessment;
      reportUrl = body.reportUrl ?? "";
      serverStatus = body.row?.status ?? "draft";
      syncStatus = body.row?.zolato_sync_status ?? "not_sent";
      syncError = body.row?.zolato_last_error ?? null;
      carriedCustomerId = null;
      planTouched = true;
      unlockedForEdit = false;
      setSaved("Loaded", "ok");
    }
    stash();
    renderAll();
  }

  /* ----------------------------------------------------------- start over */

  /**
   * Return the screen to a blank assessment.
   *
   * The server copy is untouched: anything already saved keeps its row, its
   * report token and its photos, and stays reachable through the search on
   * the finish card. This clears only what is in front of the owner, which
   * is what matters when the next house is a different customer.
   */
  function resetAll() {
    window.clearTimeout(saveTimer);
    state = blank();
    reportUrl = "";
    serverStatus = "draft";
    syncStatus = "not_sent";
    syncError = null;
    carriedCustomerId = null;
    pendingArea = null;
    planTouched = false;
    unlockedForEdit = false;
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* nothing to clear */
    }
    clearErr();
    setSaved("New assessment. Not saved yet");
    renderAll();
    window.scrollTo({ top: 0 });
  }

  $("btn-new").addEventListener("click", () => {
    const hasWork =
      state.customer.name.trim() !== "" || state.photos.length > 0 || state.selected.length > 0;
    // A sent assessment is already safe on the server, so clearing it costs
    // nothing and needs no warning. An unsent one does.
    if (hasWork && state.status !== "sent") {
      const ok = window.confirm(
        "Start a new assessment? Anything on this screen that has not been sent will be cleared.",
      );
      if (!ok) return;
    }
    resetAll();
  });

  /* ----------------------------------------------------------------- boot */

  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const draft = JSON.parse(raw) as Assessment;
      // Only restore a draft that was never finished. A sent one lives on the
      // server, and carrying it forward would put the last customer's details
      // on the screen at the next house.
      if (draft?.version === 1 && draft.status === "draft") {
        state = { ...blank(), ...draft };
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    }
  } catch {
    /* a corrupt draft is not worth failing the page over */
  }

  renderAll();

  fetch("/tools/wca/api/me")
    .then((r) => r.json())
    .then((info: { ok?: boolean; company?: string; brand?: string | null; source?: string; defaultSource?: string; error?: string }) => {
      $("zolato-line").textContent = info.ok
        ? `Zolato connection: ${info.company}, brand ${info.brand ?? "not found"}, source ${info.source}` +
          (info.defaultSource && info.source !== info.defaultSource
            ? ` (falls back to ${info.defaultSource} if that source is not in Zolato)`
            : "")
        : `Zolato connection: ${info.error ?? "unavailable"}`;
    })
    .catch(() => {
      $("zolato-line").textContent = "Zolato connection: unavailable";
    });
}
