// The photo of the day behind the inbox-zero reward (web/features/reward). It is a photo of the city of the person's
// time zone (the browser's IANA zone, for example America/Sao_Paulo gives São Paulo's photo): no IP geo, no prompt,
// not stored or logged. It is found on Wikimedia Commons, a public image search with no key and no account. deco.chat
// sends nothing of the person to it, only the zone's city name. Only freely licensed files (CC0, CC BY, CC BY-SA,
// public domain) with an author, wider than tall. The answer is kept in KV per city per day (one Commons call per city
// per day, and there are about 400 zones), also "nothing usable"; a failed call is kept 10 minutes, so a Commons
// outage costs one call per city per 10 minutes.
// No city, or nothing usable: a curated landscape from Commons, picked by the date.
import type { DayPhoto } from "../shared/schemas";

/** Featured landscapes on Wikimedia Commons (each URL answered 200 on 2026-12-09). */
export const LANDSCAPES: readonly Omit<DayPhoto, "city">[] = [
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/2013_Rainbow_over_Washfold.jpg/1920px-2013_Rainbow_over_Washfold.jpg",
    page: "https://commons.wikimedia.org/wiki/File:2013_Rainbow_over_Washfold.jpg",
    author: "Kreuzschnabel",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Arauc%C3%A1rias_ao_fundo_Parque_Nacional_da_Serra_da_Bocaina_-_denoise.jpg/1920px-Arauc%C3%A1rias_ao_fundo_Parque_Nacional_da_Serra_da_Bocaina_-_denoise.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Arauc%C3%A1rias_ao_fundo_Parque_Nacional_da_Serra_da_Bocaina_-_denoise.jpg",
    author: "Heris Luiz Cordeiro Rocha",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Amanecer_en_el_lago_Titicaca%2C_Puno%2C_Per%C3%BA%2C_2015-08-01%2C_DD_01.JPG/1920px-Amanecer_en_el_lago_Titicaca%2C_Puno%2C_Per%C3%BA%2C_2015-08-01%2C_DD_01.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Amanecer_en_el_lago_Titicaca,_Puno,_Per%C3%BA,_2015-08-01,_DD_01.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/ARG-2016-Aerial-Tierra_del_Fuego_%28Ushuaia%29%E2%80%93Valle_Carbajal_01.jpg/1920px-ARG-2016-Aerial-Tierra_del_Fuego_%28Ushuaia%29%E2%80%93Valle_Carbajal_01.jpg",
    page: "https://commons.wikimedia.org/wiki/File:ARG-2016-Aerial-Tierra_del_Fuego_(Ushuaia)%E2%80%93Valle_Carbajal_01.jpg",
    author: "Godot13",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Berchtesgaden_02.jpg/1920px-Berchtesgaden_02.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Berchtesgaden_02.jpg",
    author: "Dmytro Balkhovitin",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/2019_-_Parc_national_des_Pyrenees_-_Vall%C3%A9e_de_Gavarnie.jpg/1920px-2019_-_Parc_national_des_Pyrenees_-_Vall%C3%A9e_de_Gavarnie.jpg",
    page: "https://commons.wikimedia.org/wiki/File:2019_-_Parc_national_des_Pyrenees_-_Vall%C3%A9e_de_Gavarnie.jpg",
    author: "Moahim",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/Dawn_on_S%C3%A8te_and_the_%C3%89tang_de_Thau.jpg/1920px-Dawn_on_S%C3%A8te_and_the_%C3%89tang_de_Thau.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Dawn_on_S%C3%A8te_and_the_%C3%89tang_de_Thau.jpg",
    author: "Christian Ferrer",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Cirque_de_Gavarnie%2C_Haute-Pyr%C3%A9n%C3%A9es%2C_France.jpg/1920px-Cirque_de_Gavarnie%2C_Haute-Pyr%C3%A9n%C3%A9es%2C_France.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Cirque_de_Gavarnie,_Haute-Pyr%C3%A9n%C3%A9es,_France.jpg",
    author: "Benh LIEU SONG",
    license: "CC BY-SA 2.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/40/Isla_del_Pescado%2C_Salar_de_Uyuni%2C_Bolivia%2C_2016-02-04%2C_DD_42.JPG/1920px-Isla_del_Pescado%2C_Salar_de_Uyuni%2C_Bolivia%2C_2016-02-04%2C_DD_42.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Isla_del_Pescado,_Salar_de_Uyuni,_Bolivia,_2016-02-04,_DD_42.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Dead_Vlei%2C_Sossusvlei%2C_Namibia%2C_2018-08-06%2C_DD_086.jpg/1920px-Dead_Vlei%2C_Sossusvlei%2C_Namibia%2C_2018-08-06%2C_DD_086.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Dead_Vlei,_Sossusvlei,_Namibia,_2018-08-06,_DD_086.jpg",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/33/Grose_Valley%2C_NSW%2C_Australia_-_April_2013.jpg/1920px-Grose_Valley%2C_NSW%2C_Australia_-_April_2013.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Grose_Valley,_NSW,_Australia_-_April_2013.jpg",
    author: "Diliff",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/92/Glen_Coe_Rainbow.jpg/1920px-Glen_Coe_Rainbow.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Glen_Coe_Rainbow.jpg",
    author: "Colin",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/Fiordo_de_Geiranger_desde_Flydalsjuvet%2C_Noruega%2C_2019-09-07%2C_DD_59.jpg/1920px-Fiordo_de_Geiranger_desde_Flydalsjuvet%2C_Noruega%2C_2019-09-07%2C_DD_59.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Fiordo_de_Geiranger_desde_Flydalsjuvet,_Noruega,_2019-09-07,_DD_59.jpg",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Himalayas%2C_Nepal.jpg/1920px-Himalayas%2C_Nepal.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Himalayas,_Nepal.jpg",
    author: "Vyacheslav Argenberg",
    license: "CC BY 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/33/Lake_Sylvester_during_the_sunrise%2C_Kahurangi%2C_New_Zealand.jpg/1920px-Lake_Sylvester_during_the_sunrise%2C_Kahurangi%2C_New_Zealand.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Lake_Sylvester_during_the_sunrise,_Kahurangi,_New_Zealand.jpg",
    author: "Michal Klajban",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Len%C3%A7%C3%B3is_de_Areia.JPG/1920px-Len%C3%A7%C3%B3is_de_Areia.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Len%C3%A7%C3%B3is_de_Areia.JPG",
    author: "Jardelsliumba",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Le_Ngauruhoe_et_le_Ruapehu_vus_du_sommet_du_Tongariro.jpg/1920px-Le_Ngauruhoe_et_le_Ruapehu_vus_du_sommet_du_Tongariro.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Le_Ngauruhoe_et_le_Ruapehu_vus_du_sommet_du_Tongariro.jpg",
    author: "Eusebius",
    license: "CC BY 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Kuang_Si_Falls_and_its_emerald_water_pools_in_Luang_Prabang_province_Laos.jpg/1920px-Kuang_Si_Falls_and_its_emerald_water_pools_in_Luang_Prabang_province_Laos.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Kuang_Si_Falls_and_its_emerald_water_pools_in_Luang_Prabang_province_Laos.jpg",
    author: "Basile Morin",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Guaratiba_morning.jpg/1920px-Guaratiba_morning.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Guaratiba_morning.jpg",
    author: "Jonathan Wilkins and edited by Poco a poco",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Seljalandsfoss%2C_Su%C3%B0urland%2C_Islandia%2C_2014-08-16%2C_DD_201-203_HDR.JPG/1920px-Seljalandsfoss%2C_Su%C3%B0urland%2C_Islandia%2C_2014-08-16%2C_DD_201-203_HDR.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Seljalandsfoss,_Su%C3%B0urland,_Islandia,_2014-08-16,_DD_201-203_HDR.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Salar_de_Uyuni%2C_Bolivia%2C_2016-02-04%2C_DD_10-12_HDR.JPG/1920px-Salar_de_Uyuni%2C_Bolivia%2C_2016-02-04%2C_DD_10-12_HDR.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Salar_de_Uyuni,_Bolivia,_2016-02-04,_DD_10-12_HDR.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fc/Tuscan_Landscape_6.JPG/1920px-Tuscan_Landscape_6.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Tuscan_Landscape_6.JPG",
    author: "Martin Falbisoner",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/South_over_the_Quiraing%2C_Isle_of_Skye_-_2.jpg/1920px-South_over_the_Quiraing%2C_Isle_of_Skye_-_2.jpg",
    page: "https://commons.wikimedia.org/wiki/File:South_over_the_Quiraing,_Isle_of_Skye_-_2.jpg",
    author: "Colin",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b2/Sugarloaf_Sunrise_2.jpg/1920px-Sugarloaf_Sunrise_2.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Sugarloaf_Sunrise_2.jpg",
    author: "Donatas Dabravolskas",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://upload.wikimedia.org/wikipedia/commons/f/f9/St_Moritz_Muottas.jpg",
    page: "https://commons.wikimedia.org/wiki/File:St_Moritz_Muottas.jpg",
    author: "Murdockcrc",
    license: "CC BY 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Serran%C3%ADa_de_Hornocal_up_close_near_Humahuaca.jpg/1920px-Serran%C3%ADa_de_Hornocal_up_close_near_Humahuaca.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Serran%C3%ADa_de_Hornocal_up_close_near_Humahuaca.jpg",
    author: "Havardtl",
    license: "CC BY 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7c/Princetown_%28AU%29%2C_Port_Campbell_National_Park%2C_Twelve_Apostles_--_2019_--_0930.jpg/1920px-Princetown_%28AU%29%2C_Port_Campbell_National_Park%2C_Twelve_Apostles_--_2019_--_0930.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Princetown_(AU),_Port_Campbell_National_Park,_Twelve_Apostles_--_2019_--_0930.jpg",
    author: "Dietmar Rabich",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4c/Laguna_Miscanti%2C_Chile%2C_2016-02-08%2C_DD_32.JPG/1920px-Laguna_Miscanti%2C_Chile%2C_2016-02-08%2C_DD_32.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Laguna_Miscanti,_Chile,_2016-02-08,_DD_32.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/81/Gullfoss%2C_Su%C3%B0urland%2C_Islandia%2C_2014-08-16%2C_DD_119.JPG/1920px-Gullfoss%2C_Su%C3%B0urland%2C_Islandia%2C_2014-08-16%2C_DD_119.JPG",
    page: "https://commons.wikimedia.org/wiki/File:Gullfoss,_Su%C3%B0urland,_Islandia,_2014-08-16,_DD_119.JPG",
    author: "Diego Delso",
    license: "CC BY-SA 4.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/93/Parque_Estadual_Ilha_do_Mel.jpg/1920px-Parque_Estadual_Ilha_do_Mel.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Parque_Estadual_Ilha_do_Mel.jpg",
    author: "Kendy Fujita",
    license: "CC BY-SA 3.0",
  },
  {
    url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6d/Mount_Ida_chain_Messara_plain_from_Phaistos_Crete_Greece.jpg/1920px-Mount_Ida_chain_Messara_plain_from_Phaistos_Crete_Greece.jpg",
    page: "https://commons.wikimedia.org/wiki/File:Mount_Ida_chain_Messara_plain_from_Phaistos_Crete_Greece.jpg",
    author: "Jebulon",
    license: "CC0",
  },
];

const UA = "deco.chat/1.0 (https://chat.decocms.com)";
const API = "https://commons.wikimedia.org/w/api.php";
const HOSTS = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const FREE = /^(CC0|CC BY(-SA)?( \d(\.\d)?)?|Public domain|PD\b)/i;
const DAY_TTL = 2 * 86400,
  MISS_TTL = 600;

/** The UTC day of a time: the photo changes at 00:00 UTC. */
export const photoDay = (now: number) =>
  new Date(now).toISOString().slice(0, 10);

/** One item of the list for the day, the same for the whole day (a small string hash of the day). */
export function pickByDay<T>(list: readonly T[], day: string): T | undefined {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

type Info = {
  thumburl?: string;
  descriptionurl?: string;
  width?: number;
  height?: number;
  extmetadata?: Record<string, { value?: unknown } | undefined>;
};
/** The usable photos of a Commons answer (generator=search, prop=imageinfo): free license, an author, landscape,
 *  1280 px wide at least, a Commons host, and the city's name in the file's title. */
export function commonsPhotos(
  body: unknown,
  city: string,
): Omit<DayPhoto, "city">[] {
  const pages = (body as { query?: { pages?: unknown } } | null)?.query?.pages;
  if (!Array.isArray(pages)) return [];
  const name = fold(city);
  const out: Omit<DayPhoto, "city">[] = [];
  for (const page of pages as { title?: unknown; imageinfo?: Info[] }[]) {
    const info = page.imageinfo?.[0];
    if (!info?.thumburl || !info.descriptionurl || !info.width || !info.height)
      continue;
    if (typeof page.title !== "string" || !fold(page.title).includes(name))
      continue;
    const ratio = info.width / info.height;
    if (ratio < 1.3 || ratio > 2.4 || info.width < 1280) continue;
    const license = String(info.extmetadata?.LicenseShortName?.value ?? "");
    const author = plain(String(info.extmetadata?.Artist?.value ?? "")).slice(
      0,
      80,
    );
    if (!FREE.test(license) || !author) continue;
    let url: URL;
    try {
      url = new URL(info.thumburl);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || !HOSTS.has(url.host)) continue;
    url.search = "";
    out.push({ url: url.href, page: info.descriptionurl, author, license });
  }
  return out;
}

/** The city of an IANA time zone ("America/Argentina/Buenos_Aires" → "Buenos Aires"), or null when the zone is not
 *  a real one or names no city (UTC, Etc/GMT+3). Only a zone the runtime knows passes, so the cache's keys stay few. */
export function zoneCity(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 64) return null;
  if (
    !/^[A-Z][A-Za-z]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(raw) ||
    raw.startsWith("Etc/")
  )
    return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: raw });
  } catch {
    return null;
  }
  const name = raw.slice(raw.lastIndexOf("/") + 1).replace(/_/g, " ");
  return /^[\p{L}][\p{L} .'-]*$/u.test(name) ? name : null;
}

/** The part of a KV namespace that this uses (OAUTH_KV in the Worker, a Map in the tests). */
export type Kv = {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
};
/** The photo for this city and day. One Commons call per city per day (KV), at most one call per request, 5 s max. */
export async function photoFor(
  city: string | null,
  day: string,
  kv: Kv,
  fetcher: typeof fetch = fetch,
): Promise<DayPhoto> {
  const fallback = (): DayPhoto => ({
    ...pickByDay(LANDSCAPES, day)!,
    city: null,
  });
  if (!city) return fallback();
  const key = `dayphoto:v1:${day}:${fold(city).replace(/[^a-z0-9]+/g, "-")}`;
  const kept = await kv.get(key).catch(() => null);
  if (kept === "miss") return fallback();
  if (kept) {
    try {
      return JSON.parse(kept) as DayPhoto;
    } catch {
      /* A broken copy: ask again. */
    }
  }
  let found: DayPhoto | null = null,
    failed = true;
  try {
    const q = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrlimit: "30",
      gsrsearch: `"${city.replace(/"/g, "")}" (skyline OR panorama OR landscape) filetype:bitmap`,
      prop: "imageinfo",
      iiprop: "url|extmetadata|size",
      iiextmetadatafilter: "LicenseShortName|Artist",
      iiurlwidth: "1600",
      format: "json",
      formatversion: "2",
    });
    const res = await fetcher(`${API}?${q}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    const body: unknown = res.ok ? await res.json() : null;
    // Commons says "too busy" with a 200 and an `error`: that is a failure (kept 10 minutes), not "nothing usable".
    if (body && !(body as { error?: unknown }).error) {
      failed = false;
      const photo = pickByDay(commonsPhotos(body, city), day);
      if (photo) found = { ...photo, city };
    } else console.error("dayphoto", res.status, city);
  } catch (error) {
    console.error("dayphoto", String(error));
  }
  await kv
    .put(key, found ? JSON.stringify(found) : "miss", {
      expirationTtl: failed ? MISS_TTL : DAY_TTL,
    })
    .catch(() => {});
  return found ?? fallback();
}
