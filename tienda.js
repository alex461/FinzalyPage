import { IS_READY, STATES, TYPES, el, getPrices, getProducts, getRate, getStore, photo, rating, safeUrl, showStatus } from "./tiendas-datos.js";

const $ = id => document.getElementById(id);
const status = $("status"), productStatus = $("product-status"), more = $("more"), dialog = $("product");
const storeId = new URLSearchParams(location.search).get("id") || "";
const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
let rate = null, next = null;

/** [1,2,3,6] -> "Lunes a Miércoles y Sábado", igual que en la app. */
function formatDays(days) {
    const sorted = [...new Set(days)].filter(day => DAYS[day]).sort((a, b) => a - b);
    const ranges = [];
    for (const day of sorted) {
        const last = ranges[ranges.length - 1];
        if (last && last[last.length - 1] === day - 1) last.push(day); else ranges.push([day]);
    }
    const names = ranges.map(range => range.length === 1 ? DAYS[range[0]]
        : `${DAYS[range[0]]} ${range.length === 2 ? "y" : "a"} ${DAYS[range[range.length - 1]]}`);
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** Solo dígitos y con código de país: 0412… pasa a 58412… */
const phoneDigits = value => String(value || "").replace(/\D/g, "").replace(/^0+/, "58").replace(/^580/, "58");

function contactLinks(store) {
    const link = (href, textContent, primary) =>
        el("a", { className: primary ? "button" : "button secondary", href, textContent, target: "_blank", rel: "noopener noreferrer nofollow ugc" });
    const links = [], networks = Array.isArray(store.socialNetworks) ? store.socialNetworks : [];
    const valueOf = type => networks.find(network => network?.typeSocialNetwork === type)?.link;

    const whatsapp = phoneDigits(valueOf(1));
    if (whatsapp.length >= 10) links.push(link(`https://wa.me/${whatsapp}`, "WhatsApp", true));
    const phone = phoneDigits(valueOf(0) || store.phone);
    if (phone.length >= 10) links.push(link(`tel:+${phone}`, "Llamar", !links.length));
    for (const [type, name] of [[2, "Facebook"], [3, "Instagram"], [4, "Behance"]]) {
        const url = safeUrl(valueOf(type));
        if (url) links.push(link(url, name));
    }
    const { latitude, longitude } = store.geoLocation || {};
    if (latitude || longitude) links.push(link(`https://www.google.com/maps?q=${Number(latitude)},${Number(longitude)}`, "Ver en el mapa"));
    return links;
}

function showStore(store) {
    const name = store.name || "Tienda";
    document.title = `${name} - Finzaly`;
    $("banner").replaceWith(photo(store.bannerImage, name, "photo banner"));
    $("name").textContent = name;
    $("meta").append(...[
        [TYPES[store.establishmentType], STATES[store.state]].filter(Boolean).join(" · "),
        rating(store),
    ].filter(Boolean).map(textContent => el("span", { className: "muted", textContent })));
    if (store.delivery) $("meta").append(el("span", { className: "tag", textContent: store.establishmentType === 1 ? "A domicilio" : "Hace envíos" }));
    $("contact").append(...contactLinks(store));

    const promos = (Array.isArray(store.promotions) ? store.promotions : []).filter(promo => {
        const expires = promo?.promotionExpiration?.toMillis?.();
        return promo?.enablePromotion && safeUrl(promo.promotionalImage) && (!expires || expires > Date.now());
    });
    $("promos").append(...promos.map(promo => el("img", { src: safeUrl(promo.promotionalImage), alt: `Promoción de ${name}`, loading: "lazy" })));
    $("promos-section").hidden = !promos.length;

    const schedule = (Array.isArray(store.schedule) ? store.schedule : []).filter(item => Array.isArray(item?.days) && item.days.length);
    $("schedule").append(...schedule.map(item => el("div", {},
        el("span", { textContent: formatDays(item.days) }),
        el("strong", { textContent: `${item.opening || ""} – ${item.closing || ""}` }))));
    $("schedule-section").hidden = !schedule.length;

    const address = [store.direction, store.addressDetail].filter(Boolean).join("\n");
    $("address").textContent = address;
    $("address-section").hidden = !address;
    $("description").textContent = store.description || "";
    $("about-section").hidden = !store.description;
}

function openProduct(product) {
    const { main, other } = getPrices(product, rate);
    const images = [product.image1, product.image2, product.image3].map(safeUrl).filter(Boolean);
    $("product-photos").replaceChildren(...images.map(src => el("img", { src, alt: product.name || "Producto" })));
    $("product-photos").hidden = !images.length;
    $("product-name").textContent = product.name || "Producto";
    $("product-price").textContent = main;
    $("product-other").textContent = other ? `Aprox. ${other}` : "";
    $("product-description").textContent = product.description || "";
    dialog.showModal();
}

function productCard(product) {
    const { main, other } = getPrices(product, rate);
    const card = el("button", { className: "card", type: "button", onclick: () => openProduct(product) },
        photo(product.image1, product.name),
        el("span", { className: "card-body" },
            el("span", { className: "card-title", textContent: product.name || "Producto" }),
            el("span", { className: "price", textContent: main }),
            other ? el("span", { className: "muted small", textContent: `Aprox. ${other}` }) : null));
    return el("li", {}, card);
}

async function loadProducts() {
    more.disabled = true;
    try {
        const page = await getProducts(storeId, next);
        next = page.next;
        $("products").append(...page.items.map(productCard));
        more.hidden = !next;
        productStatus.hidden = true;
        if (!$("products").children.length) showStatus(productStatus, "Esta tienda todavía no ha publicado productos.");
    } catch (error) {
        console.error(error);
        more.hidden = true;
        showStatus(productStatus, "No se pudieron cargar los productos.", loadProducts);
    } finally {
        more.disabled = false;
    }
}

async function start() {
    if (!IS_READY) return showStatus(status, "Muy pronto podrás ver aquí las tiendas.");
    showStatus(status, "Cargando tienda…");
    try {
        // Un id con "/" apuntaría a otro documento.
        const [store, currentRate] = await Promise.all([storeId && !storeId.includes("/") ? getStore(storeId) : null, getRate()]);
        if (!store) return showStatus(status, "Esta tienda no está disponible.");
        rate = currentRate;
        $("rate").hidden = !rate;
        showStore(store);
        status.hidden = true;
        $("store").hidden = false;
        await loadProducts();
    } catch (error) {
        console.error(error);
        showStatus(status, "No se pudo cargar la tienda. Revisa tu conexión.", start);
    }
}

more.addEventListener("click", loadProducts);
$("close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
start();
