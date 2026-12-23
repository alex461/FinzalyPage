// Lectura de tiendas y productos, y utilidades que comparten tiendas.html y tienda.html.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
    getFirestore, connectFirestoreEmulator, collection, doc, documentId,
    getDoc, getDocs, limit, orderBy, query, startAfter, where
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { firebaseConfig } from "./firebase-config.js";

// En el PC (localhost) se usan datos de ejemplo del emulador, nunca los reales.
export const IS_LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
export const IS_READY = IS_LOCAL || Boolean(firebaseConfig.apiKey);

let db = null;
if (IS_READY) {
    db = getFirestore(initializeApp(IS_LOCAL ? { projectId: "demo-finzaly", apiKey: "demo" } : firebaseConfig));
    if (IS_LOCAL) connectFirestoreEmulator(db, "127.0.0.1", 9611);
}

const VENEZUELA = 0;
const STORES_PER_PAGE = 12;
const PRODUCTS_PER_PAGE = 24;

// Mismos códigos que la base de datos de la app (tabla states).
export const STATES = ["Amazonas", "Anzoátegui", "Apure", "Aragua", "Barinas", "Bolívar", "Carabobo", "Cojedes",
    "Delta Amacuro", "Falcón", "Guárico", "Mérida", "Lara", "Miranda", "Monagas", "Nueva Esparta", "Portuguesa",
    "Táchira", "Trujillo", "La Guaira", "Yaracuy", "Zulia", "Sucre", "Distrito Capital"];
export const TYPES = ["Venta de productos", "Oferta de servicios"];

// Pide un documento de más para saber si queda otra página.
async function getPage(ref, filters, size, after) {
    const parts = [...filters, orderBy(documentId())];
    if (after) parts.push(startAfter(after));
    const { docs } = await getDocs(query(ref, ...parts, limit(size + 1)));
    const items = docs.slice(0, size).map(d => ({ id: d.id, ...d.data() }));
    return { items, next: docs.length > size ? items[items.length - 1].id : null };
}

export function getStores({ type = null, state = null } = {}, after = null) {
    // Las reglas exigen el filtro enabledStore: sin él, la consulta se rechaza.
    const filters = [where("enabledStore", "==", true), where("country", "==", VENEZUELA)];
    if (type !== null) filters.push(where("establishmentType", "==", type));
    if (state !== null) filters.push(where("state", "==", state));
    return getPage(collection(db, "stores"), filters, STORES_PER_PAGE, after);
}

/** Devuelve null si la tienda no existe o su dueño la tiene oculta. */
export async function getStore(id) {
    try {
        const snapshot = await getDoc(doc(db, "stores", id));
        return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
    } catch (error) {
        if (error.code === "permission-denied") return null;
        throw error;
    }
}

export function getProducts(storeId, after = null) {
    return getPage(collection(db, "stores", storeId, "products"), [], PRODUCTS_PER_PAGE, after);
}

/** Tasa oficial del BCV, la misma fuente que usa la app. Si falla, solo se muestra el precio original. */
export async function getRate() {
    try {
        const response = await fetch("https://ve.dolarapi.com/v1/dolares/oficial", { signal: AbortSignal.timeout(6000) });
        const rate = Number((await response.json()).promedio);
        return rate > 0 ? rate : null;
    } catch {
        return null;
    }
}

const money = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });

/** anchoredRate: el precio está fijado en bolívares; si no, está en divisa. */
export function getPrices(product, rate) {
    const price = Number(product.price) || 0;
    const inBs = value => `${money.format(value)} Bs`;
    const inUsd = value => `${money.format(value)} $`;
    if (product.anchoredRate) return { main: inBs(price), other: rate ? inUsd(price / rate) : "" };
    return { main: inUsd(price), other: rate ? inBs(price * rate) : "" };
}

/** Crea un elemento. El texto siempre va como texto: lo escriben los dueños y no debe interpretarse como HTML. */
export function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(child => child !== null && child !== undefined && child !== ""));
    return node;
}

/** Solo admite enlaces https, para descartar direcciones peligrosas como "javascript:". */
export function safeUrl(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    if (IS_LOCAL && value.startsWith("/demo/")) return value;
    try {
        const url = new URL(value.trim());
        return url.protocol === "https:" ? url.href : null;
    } catch {
        return null;
    }
}

export function photo(url, name, className = "photo") {
    const box = el("span", { className }, (name || "?").trim().charAt(0).toUpperCase());
    const src = safeUrl(url);
    if (src) {
        const image = el("img", { src, alt: "", loading: "lazy" });
        image.addEventListener("error", () => image.remove());
        box.append(image);
    }
    return box;
}

export function rating(store) {
    const total = Number(store.totalComments) || 0;
    const average = Number(store.ratingAverage) || 0;
    if (!total || !average) return "";
    return `★ ${average.toFixed(1).replace(".", ",")} (${total} ${total === 1 ? "opinión" : "opiniones"})`;
}

export function showStatus(box, text, retry = null) {
    box.replaceChildren(el("p", { textContent: text }));
    if (retry) box.append(el("button", { className: "button", type: "button", textContent: "Reintentar", onclick: retry }));
    box.hidden = false;
}
