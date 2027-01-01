import { afterEach, describe, expect, it, vi } from "vitest";
import { DiscoverVenuesQuery } from "../packages/domain/src/schemas/venue-discovery";
import {
  OpenStreetMapLocationError,
  OpenStreetMapRequestError,
  searchOpenStreetMap,
} from "../apps/web/lib/openstreetmap";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const overpassResponse = {
  elements: [
    {
      type: "node",
      id: 123,
      lat: 42.9136,
      lon: -83.705,
      tags: {
        name: "Central Study Library",
        amenity: "library",
        "addr:housenumber": "123",
        "addr:street": "Main Street",
        "addr:city": "Flint",
      },
    },
  ],
};

describe("DiscoverVenuesQuery coordinate validation", () => {
  it("rejects explicitly blank coordinates without coercing them to zero", () => {
    const result = DiscoverVenuesQuery.safeParse({
      lat: "",
      lng: "",
      location: "Brooklyn",
    });

    expect(result.success).toBe(false);
  });

  it("accepts zero as a valid latitude and longitude", () => {
    const result = DiscoverVenuesQuery.safeParse({
      lat: "0",
      lng: "0",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.lat).toBe(0);
      expect(result.data.lng).toBe(0);
    }
  });

  it("accepts the combined study-spot discovery type", () => {
    const result = DiscoverVenuesQuery.safeParse({
      lat: "40.672",
      lng: "-73.968",
      type: "study_spot",
    });
    expect(result.success).toBe(true);
  });

  it("continues to allow a typed location without coordinate parameters", () => {
    const result = DiscoverVenuesQuery.safeParse({
      location: "Brooklyn",
    });

    expect(result.success).toBe(true);
  });
});

describe("searchOpenStreetMap", () => {
  it("searches nearby places from browser coordinates without an API key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(overpassResponse), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
      type: "library",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://overpass.private.coffee/api/interpreter");
    expect(options.method).toBe("POST");
    expect((options.headers as Record<string, string>)["User-Agent"]).toContain("StudyOrbit");
    const query = new URLSearchParams(String(options.body)).get("data");
    expect(query).toContain('["amenity"="library"]');
    // Tags inside a bounding box first, then around: on that set only. around:
    // over the whole area takes 6-12 s past 1 km on the public servers.
    const [south, west, north, east] = query!.match(/\[bbox:([^\]]+)\]/)![1].split(",").map(Number);
    expect(north - 42.9136).toBeCloseTo(5000 / 111_320, 5);
    expect(42.9136 - south).toBeCloseTo(5000 / 111_320, 5);
    expect(west).toBeLessThan(-83.705);
    expect(east).toBeGreaterThan(-83.705);
    expect(query).toContain('node["amenity"="library"]["name"];');
    expect(query).toContain('way["amenity"="library"]["name"];');
    expect(query).toContain("node.candidates(around:5000,42.9136,-83.705);");
    expect(query).toContain("way.candidates(around:5000,42.9136,-83.705);");
    expect(query?.match(/around:/g)).toHaveLength(2);
    expect(query).toContain("[timeout:10]");
    expect(query).toContain("out tags center qt 40;");
    expect(places).toEqual([
      expect.objectContaining({
        placeId: "node/123",
        name: "Central Study Library",
        category: "library",
        address: "123 Main Street, Flint",
        source: "openstreetmap",
      }),
    ]);
  });

  it("uses one Overpass query for the combined study-spot categories", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(overpassResponse), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 20,
      type: "study_spot",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const query = new URLSearchParams(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).get("data");
    expect(query).toContain('["amenity"="library"]');
    expect(query).toContain('["amenity"="cafe"]');
    expect(query).toContain('["shop"="coffee"]');
    expect(query).toContain('["office"="coworking"]');
    expect(places[0]?.category).toBe("library");
  });

  it("tries the North American public Overpass instance when the first is unavailable", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(overpassResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
      type: "library",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe("https://ovp.dresel.systems/api-na/interpreter");
    expect(places[0]?.name).toBe("Central Study Library");
  });

  it("treats Coffee shop as a category instead of a literal venue-name filter", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(overpassResponse), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await searchOpenStreetMap({
      q: "Coffee shop",
      type: "cafe",
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
    });

    const query = new URLSearchParams(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).get("data");
    expect(query).toContain('["amenity"="cafe"]');
    expect(query).not.toContain('["name"~"Coffee shop",i]');
  });

  it("searches both common OpenStreetMap coffee-shop tags", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(overpassResponse), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await searchOpenStreetMap({
      q: "Coffee shop",
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
    });

    const query = new URLSearchParams(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).get("data");
    expect(query).toContain('["amenity"="cafe"]');
    expect(query).toContain('["shop"="coffee"]');
  });

  it("geocodes a manually entered location before searching Overpass", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ lat: "42.9136", lon: "-83.705" }]), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(overpassResponse), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      location: "15 Mackay Place, Flint, MI",
      radius: 3000,
      limit: 8,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("nominatim.openstreetmap.org/search");
    expect(fetchMock.mock.calls[1][0]).toBe("https://overpass.private.coffee/api/interpreter");
    expect(places[0]?.name).toBe("Central Study Library");
  });


  it("falls back to Photon when Nominatim is unavailable for a typed location", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("Nominatim unavailable", { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        features: [{
          geometry: { coordinates: [-83.705, 42.9136] },
          properties: { name: "Flint" },
        }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(overpassResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      location: "Flint, Michigan",
      radius: 5000,
      limit: 10,
      type: "cafe",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain("nominatim.openstreetmap.org/search");
    expect(String(fetchMock.mock.calls[1][0])).toContain("photon.komoot.io/api/");
    expect(fetchMock.mock.calls[2][0]).toBe("https://overpass.private.coffee/api/interpreter");
    expect(places[0]?.name).toBe("Central Study Library");
  });

  it("reports an unknown typed location clearly", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ features: [] })));

    await expect(searchOpenStreetMap({
      location: "A place that does not exist",
      radius: 5000,
      limit: 10,
    })).rejects.toBeInstanceOf(OpenStreetMapLocationError);
  });

  it("uses Photon nearby search when both Overpass servers are unavailable", async () => {
    const photonResponse = {
      features: [{
        type: "Feature",
        geometry: { type: "Point", coordinates: [-83.7051, 42.9137] },
        properties: {
          osm_type: "N",
          osm_id: 456,
          osm_key: "amenity",
          osm_value: "cafe",
          name: "Downtown Coffee",
          housenumber: "12",
          street: "Main Street",
          city: "Flint",
          state: "Michigan",
          country: "United States",
        },
      }],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("primary busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("regional busy", { status: 504 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(photonResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
      q: "Coffee shop",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const photonUrl = new URL(String(fetchMock.mock.calls[2][0]));
    expect(photonUrl.origin).toBe("https://photon.komoot.io");
    expect(photonUrl.pathname).toBe("/reverse");
    expect(photonUrl.searchParams.get("lat")).toBe("42.9136");
    expect(photonUrl.searchParams.get("lon")).toBe("-83.705");
    expect(photonUrl.searchParams.get("radius")).toBe("5");
    expect(photonUrl.searchParams.getAll("osm_tag")).toEqual([
      "amenity:cafe",
      "shop:coffee",
    ]);
    expect(places).toEqual([
      expect.objectContaining({
        placeId: "node/456",
        name: "Downtown Coffee",
        category: "cafe",
        address: "12 Main Street, Flint, Michigan, United States",
        source: "openstreetmap",
      }),
    ]);
  });

  it("keeps only study-spot categories in the combined Photon fallback", async () => {
    const photonResponse = {
      features: [
        {
          geometry: { coordinates: [-83.7051, 42.9137] },
          properties: {
            osm_type: "N",
            osm_id: 1101,
            osm_key: "amenity",
            osm_value: "library",
            name: "Nearby Library",
          },
        },
        {
          geometry: { coordinates: [-83.7052, 42.9138] },
          properties: {
            osm_type: "W",
            osm_id: 1102,
            osm_key: "amenity",
            osm_value: "restaurant",
            name: "Nearby Restaurant",
          },
        },
      ],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("primary busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("regional busy", { status: 504 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(photonResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 20,
      type: "study_spot",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const photonUrl = new URL(String(fetchMock.mock.calls[2][0]));
    expect(photonUrl.searchParams.getAll("osm_tag")).toEqual([
      "amenity:library",
      "amenity:cafe",
      "shop:coffee",
      "office:coworking",
    ]);
    expect(places.map((place) => place.name)).toEqual(["Nearby Library"]);
  });

  it("uses Photon when Overpass returns an empty result set", async () => {
    const photonResponse = {
      features: [{
        geometry: { coordinates: [-83.7051, 42.9137] },
        properties: {
          osm_type: "N",
          osm_id: 789,
          osm_key: "amenity",
          osm_value: "library",
          name: "Flint Community Library",
          city: "Flint",
        },
      }],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(photonResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
      type: "library",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetchMock.mock.calls[1][0])).pathname).toBe("/reverse");
    expect(places[0]?.name).toBe("Flint Community Library");
  });

  it("uses Photon forward search for a named venue and keeps it inside the selected area", async () => {
    const photonResponse = {
      features: [{
        geometry: { coordinates: [-83.7051, 42.9137] },
        properties: {
          osm_type: "W",
          osm_id: 987,
          osm_key: "amenity",
          osm_value: "library",
          name: "Flint Central Library",
          city: "Flint",
        },
      }],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("primary busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("regional busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(photonResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      q: "Flint Central Library",
      type: "library",
      lat: 42.9136,
      lng: -83.705,
      radius: 3000,
      limit: 10,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const photonUrl = new URL(String(fetchMock.mock.calls[2][0]));
    expect(photonUrl.pathname).toBe("/api/");
    expect(photonUrl.searchParams.get("q")).toBe("Flint Central Library");
    expect(photonUrl.searchParams.get("osm_tag")).toBe("amenity:library");
    expect(photonUrl.searchParams.has("bbox")).toBe(true);
    expect(places[0]?.name).toBe("Flint Central Library");
  });


  it("keeps the selected library category when the query says coffee shop in the Photon fallback", async () => {
    const photonResponse = {
      features: [
        {
          geometry: { coordinates: [-83.7051, 42.9137] },
          properties: {
            osm_type: "N",
            osm_id: 901,
            osm_key: "amenity",
            osm_value: "cafe",
            name: "A Nearby Cafe",
          },
        },
        {
          geometry: { coordinates: [-83.7052, 42.9138] },
          properties: {
            osm_type: "N",
            osm_id: 902,
            osm_key: "amenity",
            osm_value: "library",
            name: "A Nearby Library",
          },
        },
      ],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("primary busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("regional busy", { status: 504 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(photonResponse), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const places = await searchOpenStreetMap({
      q: "coffee shop",
      type: "library",
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
    });

    const photonUrl = new URL(String(fetchMock.mock.calls[2][0]));
    expect(photonUrl.pathname).toBe("/reverse");
    expect(photonUrl.searchParams.getAll("osm_tag")).toEqual(["amenity:library"]);
    expect(places.map((place) => place.name)).toEqual(["A Nearby Library"]);
    expect(places.every((place) => place.category === "library")).toBe(true);
  });

  it("surfaces public provider HTTP failures after fallback", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("still busy", { status: 429 })));

    await expect(searchOpenStreetMap({
      lat: 42.9136,
      lng: -83.705,
      radius: 5000,
      limit: 10,
    })).rejects.toBeInstanceOf(OpenStreetMapRequestError);
  });
});
