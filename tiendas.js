import { IS_READY, STATES, TYPES, el, getStores, photo, rating, showStatus } from "./tiendas-datos.js";

const $ = id => document.getElementById(id);
const list = $("stores"), status = $("status"), more = $("more"), typeSelect = $("type"), stateSelect = $("state");

TYPES.forEach((name, code) => typeSelect.append(new Option(name, code)));
STATES.map((name, code) => ({ name, code }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"))
    .forEach(({ name, code }) => stateSelect.append(new Option(name, code)));

const params = new URLSearchParams(location.search);
for (const [select, key] of [[typeSelect, "tipo"], [stateSelect, "estado"]]) {
    if ([...select.options].some(option => option.value === params.get(key))) select.value = params.get(key);
}

const selected = select => select.value === "" ? null : Number(select.value);
let next = null;
let request = 0; // Descarta respuestas de un filtro que ya no está elegido.

function storeCard(store) {
    const name = store.name || "Tienda";
    const place = [TYPES[store.establishmentType], STATES[store.state]].filter(Boolean).join(" · ");
    return el("li", {}, el("a", { className: "card", href: `tienda.html?id=${encodeURIComponent(store.id)}` },
        photo(store.bannerImage, name),
        el("span", { className: "card-body" },
            el("span", { className: "card-title", textContent: name }),
            el("span", { className: "muted small", textContent: place }),
            rating(store) ? el("span", { className: "small", textContent: rating(store) }) : null,
            store.delivery ? el("span", { className: "tag", textContent: store.establishmentType === 1 ? "A domicilio" : "Hace envíos" }) : null)));
}

async function load(reset) {
    const current = ++request;
    more.disabled = true;
    if (reset) {
        list.replaceChildren();
        more.hidden = true;
        next = null;
        showStatus(status, "Cargando tiendas…");
    }
    try {
        const page = await getStores({ type: selected(typeSelect), state: selected(stateSelect) }, next);
        if (current !== request) return;
        next = page.next;
        list.append(...page.items.map(storeCard));
        more.hidden = !next;
        status.hidden = true;
        if (!list.children.length) showStatus(status, "No hay tiendas con estos filtros.");
    } catch (error) {
        if (current !== request) return;
        console.error(error);
        more.hidden = true;
        showStatus(status, "No se pudieron cargar las tiendas. Revisa tu conexión.", () => load(reset));
    } finally {
        if (current === request) more.disabled = false;
    }
}

function changeFilter() {
    const search = new URLSearchParams();
    if (typeSelect.value) search.set("tipo", typeSelect.value);
    if (stateSelect.value) search.set("estado", stateSelect.value);
    history.replaceState(null, "", search.size ? `?${search}` : location.pathname);
    load(true);
}

if (IS_READY) {
    typeSelect.addEventListener("change", changeFilter);
    stateSelect.addEventListener("change", changeFilter);
    more.addEventListener("click", () => load(false));
    load(true);
} else {
    $("filters").hidden = true;
    showStatus(status, "Muy pronto podrás ver aquí las tiendas.");
}
