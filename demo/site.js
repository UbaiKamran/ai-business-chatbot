/* Page motion: the opening, tapping teeth, and the treatment tour. */
import { createModel } from "./model.js";

const { gsap, ScrollTrigger } = window;
gsap.registerPlugin(ScrollTrigger);
const $ = (selector) => document.querySelector(selector);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const phone = matchMedia("(max-width: 760px), (max-aspect-ratio: 1)");

// Prices shown when a tooth is tapped. They match the price list.
const PRICES = {
  l0: ["Take-home whitening kit", "$225"], r0: ["In-office whitening", "$395"],
  l1: ["Child cleaning", "$85"], r1: ["Adult cleaning", "$110"],
  l2: ["Root canal, front tooth", "$750"], r2: ["Clear aligners", "$3,400 to $5,200"],
  l3: ["Root canal, premolar", "$875"], r3: ["Filling, one surface", "$180"],
  l4: ["Porcelain crown", "$1,150"], r4: ["Zirconia crown", "$1,250"],
  l5: ["Filling, two or more surfaces", "$240"], r5: ["Root canal, molar", "$1,100"],
  l6: ["Custom night guard", "$320"], r6: ["Simple extraction", "$190"],
};

$(`.hours [data-day="${new Date().getDay()}"]`).classList.add("today");
ScrollTrigger.create({ start: () => $(".stage").offsetHeight - 64, end: "max", toggleClass: { targets: ".top", className: "solid" } });

let model;
try {
  model = createModel($(".scene canvas"));
} catch (error) {
  console.warn("3D is not available here, showing a picture instead.", error);
  document.documentElement.classList.add("no-3d");
}
if (model) start(model);

function start(model) {
  const { state } = model;
  const tag = $(".tag");
  let active = null, visible = true, dirty = true;
  const touch = () => { dirty = true; };

  function frame() {
    if (!dirty || !visible) return;
    dirty = false;
    model.render();
    if (active) placeTag();
  }

  function placeTag() {
    const { x, y } = model.above(active);
    const box = tag.getBoundingClientRect();
    const left = Math.min(Math.max(x + 6, 12), innerWidth - box.width - 12);
    tag.style.transform = `translate(${left}px, ${Math.max(y - box.height - 8, 70)}px)`;
  }

  function lift(tooth) {
    if (tooth === active) return;
    if (active) gsap.to(active, { lift: 0, duration: 0.45, ease: "power3.out", onUpdate: touch });
    active = tooth;
    tag.hidden = !tooth;
    if (!tooth) return;
    const [name, price] = PRICES[tooth.id];
    tag.querySelector(".tag-name").textContent = name;
    tag.querySelector(".tag-price").textContent = price;
    tag.dataset.chatOpen = `What is the price for ${name.toLowerCase()}?`;
    gsap.to(tooth, { lift: 1, duration: calm ? 0 : 0.6, ease: "back.out(2.2)", onUpdate: touch });
    touch();
  }

  /* Camera positions for the opening and each treatment. */
  function views() {
    const small = phone.matches;
    const near = (id, x, y, z) => {
      const p = model.get(id).home;
      const far = small ? 1.18 : 1;
      return { camX: p.x + x * far, camY: y * far, camZ: p.z + z * far, atX: p.x, atY: 0.5, atZ: p.z };
    };
    const side = small ? { shiftX: 0, shiftY: -0.19 } : { shiftX: 0.25, shiftY: 0 };
    return {
      hero: { camX: 0, camY: 6, camZ: 10.8, atX: 0, atY: 0, atZ: 0.2, shadow: 0.26, ...(small ? { shiftX: 0, shiftY: 0.04 } : { shiftX: 0.1, shiftY: 0.15 }) },
      cleaning: { camX: 2.6, camY: 2.5, camZ: 9.6, atX: 0.25, atY: 0.4, atZ: 1.2, ...side },
      filling: { ...near("r5", -0.7, 4.7, 2.3), ...side, shadow: 0 },
      crown: { ...near("l4", -3.1, 2.9, 5), atY: 0.95, ...side, shadow: 0.26 },
      whitening: { camX: 1.4, camY: 1.6, camZ: 10, atX: 0.3, atY: 0.4, atZ: 1.4, ...side },
      aligners: { camX: 1.6, camY: 4.6, camZ: 11, atX: 0.1, atY: 0.4, atZ: 0.4, ...side },
    };
  }

  /* One timeline for the whole tour. 1 unit = one screen of scrolling. */
  const STEP = 1.7;
  let tour;
  function buildTour() {
    if (tour) { tour.scrollTrigger.kill(); tour.kill(); }
    const view = views();
    Object.assign(state, view.hero, { tint: 0, neck: 1, wipe: -4, cavity: 0, fill: 0, stub: 0, crown: 0, crooked: 0, shell: 0 });
    tour = gsap.timeline({
      defaults: { ease: "none" }, onUpdate: touch,
      scrollTrigger: { trigger: ".stage", start: "top top", end: "bottom bottom", scrub: calm ? true : 0.7,
        onUpdate: (self) => { if (self.progress > 0.03) lift(null); } },
    });
    const fly = (name, k) => tour.to(state, { ...view[name], duration: 0.8, ease: "power2.inOut" }, k * STEP + 0.12);
    const act = (k, from = 0) => k * STEP + 0.92 + from; // the text is in place from here

    fly("cleaning", 0);
    tour.set(state, { neck: 1, wipe: -3.4 }, 0.1)
      .to(state, { tint: 0.95, duration: 0.4 }, 0.2)
      .to(state, { wipe: 3.4, duration: 0.66 }, act(0))
      .set(state, { tint: 0 }, act(0, 0.72));

    fly("filling", 1);
    tour.to(state, { cavity: 1, duration: 0.3 }, STEP + 0.3)
      .to(state, { fill: 1, duration: 0.62 }, act(1));

    fly("crown", 2);
    tour.to(state, { stub: 1, duration: 0.3 }, act(2, -0.15))
      .to(state, { crown: 1, duration: 0.42, ease: "power2.out" }, act(2, 0.2));

    fly("whitening", 3);
    tour.set(state, { neck: 0, wipe: -3.4 }, 3 * STEP + 0.1)
      .to(state, { tint: 0.85, duration: 0.45 }, 3 * STEP + 0.15)
      .to(state, { wipe: 3.4, duration: 0.66 }, act(3));

    fly("aligners", 4);
    tour.to(state, { crooked: 1, duration: 0.6, ease: "power1.inOut" }, 4 * STEP + 0.15)
      .to(state, { shell: 1, duration: 0.34, ease: "power2.out" }, act(4))
      .to(state, { crooked: 0, duration: 0.32, ease: "power1.inOut" }, act(4, 0.3))
      .set(state, {}, 5 * STEP);
    touch();
  }

  function resize() { model.resize(); touch(); }
  model.resize();
  buildTour();
  new ResizeObserver(resize).observe($(".scene"));
  phone.addEventListener("change", buildTour);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; touch(); }).observe($(".scene"));
  gsap.ticker.add(frame);

  /* Tapping or pointing at teeth, only while the opening is on screen. */
  const stage = $(".stage");
  const inHero = () => scrollY < innerHeight * 0.25;
  const overUi = (event) => event.target.closest("a, button");
  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || !inHero() || overUi(event)) return;
    const tooth = model.pick(event.clientX, event.clientY);
    stage.style.cursor = tooth ? "pointer" : "";
    if (tooth) lift(tooth);
    if (!calm) gsap.to(state, { yaw: (event.clientX / innerWidth - 0.5) * 0.34, pitch: (event.clientY / innerHeight - 0.5) * 0.1,
      duration: 0.9, ease: "power2.out", overwrite: "auto", onUpdate: touch });
  });
  stage.addEventListener("click", (event) => {
    if (!inHero() || overUi(event)) return;
    const tooth = model.pick(event.clientX, event.clientY);
    if (tooth) lift(tooth);
  });
  ScrollTrigger.create({ trigger: stage, start: "top+=40 top", onEnter: () => {
    stage.style.cursor = "";
    gsap.to(state, { yaw: 0, pitch: 0, duration: 0.6, overwrite: "auto", onUpdate: touch });
  } });

  /* The opening: the headline opens wide while the teeth drop into place. */
  const example = () => { if (inHero() && !active) lift(model.get("r0")); };
  if (calm || scrollY > innerHeight * 0.5) {
    example();
  } else {
    const finalWidth = parseFloat(getComputedStyle($("h1")).fontStretch) || 112;
    model.teeth.forEach((tooth) => { tooth.drop = 1; });
    document.fonts.ready.then(() => {
      gsap.fromTo("h1", { fontStretch: "50%" }, { fontStretch: `${finalWidth}%`, duration: 1.5, ease: "expo.inOut", clearProps: "fontStretch" });
      gsap.to(model.teeth, { drop: 0, duration: 0.75, ease: "bounce.out", delay: 0.35, stagger: { each: 0.055, from: "center" }, onUpdate: touch, onComplete: example });
    });
  }
  window.addEventListener("load", () => ScrollTrigger.refresh());
}
