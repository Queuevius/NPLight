// Runs in the visitor's browser. Draws the old site's Leaflet maps: on the new post form, the
// map where a Geomaxing post's place is picked by pressing it; on the map pages, a pin for
// every Geomaxing post, pressing one shows its title and words linked to the post.
// The map library itself comes first, from the page. Without it the pages still work.

type LatLng = { lat: number; lng: number };
type LMarker = {
  addTo(map: LMap): LMarker;
  bindPopup(content: HTMLElement): LMarker;
  openPopup(): LMarker;
  remove(): void;
};
type LMap = {
  setView(at: [number, number], zoom: number): LMap;
  on(event: "click", run: (e: { latlng: LatLng }) => void): void;
};
type Leaflet = {
  map(box: HTMLElement): LMap;
  tileLayer(address: string, options: Record<string, unknown>): { addTo(map: LMap): unknown };
  marker(at: [number, number]): LMarker;
};
type Pin = { lat: number; long: number; title: string; words: string; href: string; open: boolean };

declare const L: Leaflet | undefined;

// The map with its pictures, as the old site sets it up (largest zoom 18).
function start(lib: Leaflet, box: HTMLElement, at: [number, number], zoom: number): LMap {
  const map = lib.map(box).setView(at, zoom);
  lib
    .tileLayer(box.dataset["tiles"] ?? "", {
      maxZoom: 18,
      attribution: box.dataset["credit"] ?? "",
    })
    .addTo(map);
  return map;
}

// What pressing a pin shows: the title in bold, then the words, all one link to the post.
function popup(pin: Pin): HTMLElement {
  const a = document.createElement("a");
  a.className = "map-pin-link";
  a.href = pin.href;
  const b = document.createElement("b");
  b.textContent = pin.title;
  a.append(b, document.createElement("br"), pin.words);
  return a;
}

function showAll(lib: Leaflet, box: HTMLElement): void {
  const at: [number, number] = [Number(box.dataset["lat"]), Number(box.dataset["long"])];
  const map = start(lib, box, at, Number(box.dataset["zoom"] ?? "1"));
  let pins: Pin[] = [];
  try {
    pins = JSON.parse(box.dataset["pins"] ?? "[]") as Pin[];
  } catch {
    pins = [];
  }
  for (const pin of pins) {
    const marker = lib.marker([pin.lat, pin.long]).addTo(map).bindPopup(popup(pin));
    if (pin.open) marker.openPopup();
  }
}

// Fills a task's City, Region, Country and Postal boxes from a picked place, as the old task
// form does, using OpenStreetMap's free place lookup. Nothing changes if it can't be reached.
function fillPlace(form: HTMLFormElement, lookup: string, y: number, x: number): void {
  const q = `lat=${encodeURIComponent(y)}&lon=${encodeURIComponent(x)}`;
  window
    .fetch(`${lookup}?format=jsonv2&${q}`, {
      headers: { Accept: "application/json" },
    })
    .then((r) => r.json() as Promise<{ address?: Record<string, string> }>)
    .then((data) => {
      const a = data.address;
      if (a === undefined) return;
      const set = (name: string, value: string | undefined) => {
        const box = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
        if (box !== null) box.value = value ?? "";
      };
      set("city", a["city"] ?? a["town"] ?? a["village"] ?? a["hamlet"]);
      set("region", a["state"] ?? a["region"] ?? a["county"]);
      set("country", a["country"]);
      set("postal_code", a["postcode"]);
      // A post task's one Where box (LNP45c): the place's name, unless they typed one.
      const place = form.querySelector<HTMLInputElement>('input[name="place"]');
      if (place !== null && place.value.trim() === "")
        place.value = [a["city"] ?? a["town"] ?? a["village"], a["state"], a["country"]]
          .filter((x) => x !== undefined && x !== "")
          .join(", ");
    })
    .catch(() => undefined);
}

// The new post form: the map shows when Geomaxing is picked; a task's edit form: when Map is
// picked. Pressing it moves the one pin there and keeps the place in the form's lat and long
// boxes (and on a task, fills in the place's name).
function pickPlace(lib: Leaflet, box: HTMLElement): void {
  const form = box.closest("form");
  if (form === null) return;
  const lat = form.querySelector<HTMLInputElement>('input[name="lat"]');
  const long = form.querySelector<HTMLInputElement>('input[name="long"]');
  if (lat === null || long === null) return;
  let map: LMap | null = null;
  let pin: LMarker | null = null;
  const put = (y: number, x: number) => {
    if (map === null) return;
    pin?.remove();
    pin = lib.marker([y, x]).addTo(map);
  };
  const open = () => {
    if (map !== null || box.closest("[hidden]") !== null || box.offsetWidth === 0) return;
    map = start(lib, box, [32.239491, -83.141719], 5);
    if (lat.value !== "" && long.value !== "") put(Number(lat.value), Number(long.value));
    map.on("click", (e) => {
      lat.value = String(e.latlng.lat);
      long.value = String(e.latlng.lng);
      put(e.latlng.lat, e.latlng.lng);
      const lookup = box.dataset["lookup"] ?? "";
      if (lookup !== "") fillPlace(form, lookup, e.latlng.lat, e.latlng.lng);
    });
  };
  form.addEventListener("change", open);
  open();
}

if (typeof L !== "undefined") {
  for (const box of Array.from(document.querySelectorAll<HTMLElement>("[data-map]"))) {
    if (box.dataset["map"] === "view") showAll(L, box);
    else pickPlace(L, box);
  }
}
