export const BUTTON_STYLE_STORAGE_KEY = "dw-button-style";
export const BUTTON_STYLE_ATTRIBUTE = "data-button-style";
const BUTTON_STYLE_LOAD_ATTRIBUTE = "data-button-style-load";

export const GLASS_VARIANT_STORAGE_KEY = "dw-glass-variant";
export const GLASS_VARIANT_ATTRIBUTE = "data-glass-variant";

export const LIQUID_LENS_ATTRIBUTE = "data-liquid-lens";

/** Applied while <head> is parsed (before first paint): only "liquid" requests the
    optional sheets, and only "tinted" the glass's variant (Clear, the
    default, sets nothing). With "liquid" it also decides the lens
    (html[data-liquid-lens]) with lensSupported()'s checks in
    src/lib/liquid-glass.ts (a Chromium that draws url() in backdrop-filter)
    and the defs' reduced-transparency check, so the material does not change
    once the page has hydrated. Economy is the sheet's own guard. */
export const BUTTON_STYLE_SCRIPT = `(function(){try{var r=document.documentElement,s=window.localStorage;if(s.getItem(${JSON.stringify(BUTTON_STYLE_STORAGE_KEY)})==="liquid"){r.setAttribute(${JSON.stringify(BUTTON_STYLE_LOAD_ATTRIBUTE)},"pending");try{var n=navigator.userAgentData,w=window;if(n&&Array.isArray(n.brands)&&w.CSS&&CSS.supports&&CSS.supports("backdrop-filter","url(#a) blur(1px)")&&!(w.matchMedia&&w.matchMedia("(prefers-reduced-transparency: reduce)").matches))r.setAttribute(${JSON.stringify(LIQUID_LENS_ATTRIBUTE)},"");}catch(_){}}else r.removeAttribute(${JSON.stringify(BUTTON_STYLE_ATTRIBUTE)});if(s.getItem(${JSON.stringify(GLASS_VARIANT_STORAGE_KEY)})==="tinted")r.setAttribute(${JSON.stringify(GLASS_VARIANT_ATTRIBUTE)},"tinted");else r.removeAttribute(${JSON.stringify(GLASS_VARIANT_ATTRIBUTE)});}catch(_){}})();`;

/** @param {string | null | undefined} value */
export function normalizeButtonStyle(value) {
  return value === "liquid" ? "liquid" : "default";
}

export function readButtonStyle() {
  try {
    return normalizeButtonStyle(window.localStorage.getItem(BUTTON_STYLE_STORAGE_KEY));
  } catch {
    return "default";
  }
}

/* Owner (2026-11-20): the glass's three sheets (about 160 KB) are no longer
   linked on every page. The head script below links them, in their own place
   in the cascade, only when the option is on. */
export const LIQUID_GLASS_SHEETS_GLOBAL = "__dwLiquidGlassSheets";

/** Install the same loader for first paint and for the settings switch.
    Saved preferences start immediately but optional CSS never blocks rendering.
    Only all three load events may enable the material. Unfinished links are
    removed on failure/cancel/timeout; successful siblings retain cascade order.
    @param {readonly string[]} sheets @param {string} before */
export function liquidGlassSheetsScript(sheets, before) {
  return `(function(urls,before,key,style,status){
    var w=window,d=document,root=d.documentElement,links=[],loaded=[],active=false,timer;
    if(w[key])return;
    function finish(state){
      active=false;
      w.clearTimeout(timer);
      for(var i=0;i<links.length;i++){
        var link=links[i];
        if(link&&!loaded[i]){
          links[i]=null;
          if(link.parentNode)link.parentNode.removeChild(link);
        }
      }
      if(state==="liquid")root.setAttribute(style,state);else root.removeAttribute(style);
      if(state==="error")root.setAttribute(status,state);else root.removeAttribute(status);
      w.dispatchEvent(new Event("dw-button-style-change"));
    }
    function ready(){
      for(var i=0;i<urls.length;i++)if(!loaded[i])return;
      finish("liquid");
    }
    function install(i,parent,next){
      var link=d.createElement("link");
      links[i]=link;
      link.rel="stylesheet";
      link.setAttribute("data-precedence","default");
      link.setAttribute("data-liquid-glass-sheet","");
      link.addEventListener("load",function(){
        if(links[i]!==link||!active)return;
        loaded[i]=true;
        ready();
      });
      link.addEventListener("error",function(){
        if(links[i]===link&&active)finish("error");
      });
      link.href=urls[i];
      parent.insertBefore(link,next);
    }
    function request(on){
      if(!on){finish("default");return;}
      if(active||root.getAttribute(style)==="liquid")return;
      active=true;
      root.setAttribute(status,"pending");
      try{
        var all=d.querySelectorAll('link[rel="stylesheet"]'),anchor=null,i,j,next;
        for(i=0;i<all.length;i++)if(all[i].getAttribute("href")===before){anchor=all[i];break;}
        var parent=anchor?anchor.parentNode:d.head;
        timer=w.setTimeout(function(){if(active)finish("error");},4000);
        for(i=0;i<urls.length;i++){
          if(links[i]&&links[i].parentNode===parent)continue;
          loaded[i]=false;
          next=anchor;
          for(j=i+1;j<urls.length;j++)if(links[j]&&links[j].parentNode===parent){next=links[j];break;}
          install(i,parent,next);
        }
        ready();
      }catch(_){finish("error");}
    }
    w[key]=request;
    if(root.getAttribute(status)==="pending")request(true);
  })(${JSON.stringify(sheets)},${JSON.stringify(before)},${JSON.stringify(LIQUID_GLASS_SHEETS_GLOBAL)},${JSON.stringify(BUTTON_STYLE_ATTRIBUTE)},${JSON.stringify(BUTTON_STYLE_LOAD_ATTRIBUTE)});`;
}

/** @param {"liquid" | "default"} style */
export function applyButtonStyle(style) {
  if (typeof document === "undefined") return;
  const request = /** @type {any} */ (window)[LIQUID_GLASS_SHEETS_GLOBAL];
  if (typeof request === "function") {
    request(style === "liquid");
  } else {
    // Missing bootstrap is a load failure, never evidence of a usable material.
    const root = document.documentElement;
    root.removeAttribute(BUTTON_STYLE_ATTRIBUTE);
    if (style === "liquid") root.setAttribute(BUTTON_STYLE_LOAD_ATTRIBUTE, "error");
    else root.removeAttribute(BUTTON_STYLE_LOAD_ATTRIBUTE);
  }
}

/** @param {"liquid" | "default"} style */
export function setButtonStyle(style) {
  const next = normalizeButtonStyle(style);
  try {
    if (next === "liquid") window.localStorage.setItem(BUTTON_STYLE_STORAGE_KEY, "liquid");
    else window.localStorage.removeItem(BUTTON_STYLE_STORAGE_KEY);
  } catch {
    /* storage denied: the style still applies for this page view */
  }
  applyButtonStyle(next);
  window.dispatchEvent(new Event("dw-button-style-change"));
}

/** The attribute is the single source of truth, so the snapshot is a primitive. */
export function getButtonStyleSnapshot() {
  if (typeof document === "undefined") return "default";
  return document.documentElement.dataset.buttonStyle === "liquid" ? "liquid" : "default";
}

/** A requested style is not necessarily the applied style. */
export function getButtonStyleStatusSnapshot() {
  if (typeof document === "undefined") return "default";
  const load = document.documentElement.getAttribute(BUTTON_STYLE_LOAD_ATTRIBUTE);
  return load === "pending" || load === "error" ? load : getButtonStyleSnapshot();
}

export const getButtonStyleServerSnapshot = () => "default";

/** Follows other tabs: a storage event re-applies the stored value. @param {() => void} notify */
export function subscribeButtonStyle(notify) {
  const onStorage = (/** @type {StorageEvent} */ event) => {
    if (
      event.key !== null &&
      event.key !== BUTTON_STYLE_STORAGE_KEY &&
      event.key !== GLASS_VARIANT_STORAGE_KEY
    )
      return;
    if (event.key === null || event.key === BUTTON_STYLE_STORAGE_KEY) applyButtonStyle(readButtonStyle());
    if (event.key === null || event.key === GLASS_VARIANT_STORAGE_KEY) applyGlassVariant(readGlassVariant());
    notify();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("dw-button-style-change", notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("dw-button-style-change", notify);
  };
}

/* The glass's variant (iOS 26.1's Settings > Display & Brightness choice:
   Clear, the original, or Tinted, "greater opacity and contrast"). Read by
   the sheet only while the liquid style is on. */

/** @param {string | null | undefined} value */
export function normalizeGlassVariant(value) {
  return value === "tinted" ? "tinted" : "clear";
}

/** @param {"clear" | "tinted"} variant */
function applyGlassVariant(variant) {
  if (typeof document === "undefined") return;
  if (variant === "tinted") document.documentElement.dataset.glassVariant = "tinted";
  else delete document.documentElement.dataset.glassVariant;
}

/** @param {"clear" | "tinted"} variant */
export function setGlassVariant(variant) {
  const next = normalizeGlassVariant(variant);
  try {
    if (next === "tinted") window.localStorage.setItem(GLASS_VARIANT_STORAGE_KEY, "tinted");
    else window.localStorage.removeItem(GLASS_VARIANT_STORAGE_KEY);
  } catch {
    /* storage denied: the variant still applies for this page view */
  }
  applyGlassVariant(next);
  window.dispatchEvent(new Event("dw-button-style-change"));
}

export function readGlassVariant() {
  try {
    return normalizeGlassVariant(window.localStorage.getItem(GLASS_VARIANT_STORAGE_KEY));
  } catch {
    return "clear";
  }
}

export function getGlassVariantSnapshot() {
  if (typeof document === "undefined") return "clear";
  return document.documentElement.dataset.glassVariant === "tinted" ? "tinted" : "clear";
}

export const getGlassVariantServerSnapshot = () => "clear";
