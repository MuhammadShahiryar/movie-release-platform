import { mkdir, writeFile } from "node:fs/promises";
import process from "node:process";

const API_BASE_URL = "https://api.themoviedb.org/3";
const REGIONS = ["PK", "IN", "KR", "JP", "US", "GB"];
const KNOWN_PAKISTANI_TITLES = [
  { title: "The Legend of Maula Jatt", mediaType: "movie", year: 2022 },
  { title: "Joyland", mediaType: "movie", year: 2022 },
  { title: "Bol", mediaType: "movie", year: 2011 },
  { title: "Khuda Kay Liye", mediaType: "movie", year: 2007 },
  { title: "Cake", mediaType: "movie", year: 2018 },
  { title: "Punjab Nahi Jaungi", mediaType: "movie", year: 2017 },
  { title: "Humsafar", mediaType: "tv", year: 2011 },
  { title: "Zindagi Gulzar Hai", mediaType: "tv", year: 2012 },
  { title: "Parizaad", mediaType: "tv", year: 2021 },
  { title: "Suno Chanda", mediaType: "tv", year: 2018 },
  { title: "Yakeen Ka Safar", mediaType: "tv", year: 2017 },
];

function parseArguments(argv) {
  const options = {
    verifyOnly: argv.includes("--verify"),
    sampleSize: 30,
  };
  const sampleSizeIndex = argv.indexOf("--sample-size");

  if (sampleSizeIndex >= 0) {
    const value = Number(argv[sampleSizeIndex + 1]);
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      throw new Error("--sample-size must be an integer between 1 and 100");
    }
    options.sampleSize = value;
  }

  return options;
}

const options = parseArguments(process.argv.slice(2));
const bearerToken =
  process.env.TMDB_BEARER_TOKEN ?? process.env.API_Read_Access_Token;
const apiKey = process.env.TMDB_API_KEY ?? process.env.API_KEY;

if (!bearerToken && !apiKey) {
  throw new Error(
    "Set TMDB_BEARER_TOKEN (preferred) or TMDB_API_KEY in the ignored .env file.",
  );
}

function authHeaders() {
  return bearerToken ? { Authorization: `Bearer ${bearerToken}` } : undefined;
}

async function tmdb(path, parameters = {}) {
  const url = new URL(`${API_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(parameters)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  if (!bearerToken && apiKey) url.searchParams.set("api_key", apiKey);

  const response = await fetch(url, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const requestId = response.headers.get("x-request-id");
    throw new Error(
      `TMDb ${path} returned ${response.status}${requestId ? ` (request ${requestId})` : ""}`,
    );
  }

  return response.json();
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function dateWindow() {
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);
  start.setUTCDate(start.getUTCDate() - 30);
  end.setUTCDate(end.getUTCDate() + 30);
  return { start: isoDate(start), end: isoDate(end) };
}

function completeness(items, field) {
  if (items.length === 0) return 0;
  const complete = items.filter((item) => {
    const value = item[field];
    return value !== null && value !== undefined && value !== "";
  }).length;
  return Number(((complete / items.length) * 100).toFixed(1));
}

async function fetchCandidates(mediaType, region, sampleSize) {
  const { start, end } = dateWindow();
  const datePrefix =
    mediaType === "movie" ? "primary_release_date" : "air_date";
  const items = [];

  for (let page = 1; items.length < sampleSize && page <= 5; page += 1) {
    const response = await tmdb(`/discover/${mediaType}`, {
      region: mediaType === "movie" ? region : undefined,
      watch_region: region,
      [`${datePrefix}.gte`]: start,
      [`${datePrefix}.lte`]: end,
      include_adult: false,
      include_null_first_air_dates: false,
      sort_by: "popularity.desc",
      page,
    });
    items.push(...response.results);
    if (page >= response.total_pages) break;
  }

  return items.slice(0, sampleSize);
}

async function enrichCandidate(mediaType, id) {
  const append =
    mediaType === "movie"
      ? "release_dates,watch/providers,external_ids"
      : "content_ratings,watch/providers,external_ids";
  return tmdb(`/${mediaType}/${id}`, { append_to_response: append });
}

function percentage(count, total) {
  return total === 0 ? 0 : Number(((count / total) * 100).toFixed(1));
}

function movieReleaseEvidence(items, region) {
  let premiere = 0;
  let theatrical = 0;
  let digital = 0;
  let watchProvider = 0;

  for (const item of items) {
    const regionRecord = item.release_dates?.results?.find(
      (record) => record.iso_3166_1 === region,
    );
    const types = new Set(
      regionRecord?.release_dates?.map((release) => release.type) ?? [],
    );
    if (types.has(1)) premiere += 1;
    if (types.has(2) || types.has(3)) theatrical += 1;
    if (types.has(4)) digital += 1;
    if (item["watch/providers"]?.results?.[region]) watchProvider += 1;
  }

  return {
    localPremiere: percentage(premiere, items.length),
    localTheatrical: percentage(theatrical, items.length),
    localDigital: percentage(digital, items.length),
    regionalWatchProvider: percentage(watchProvider, items.length),
  };
}

function tvReleaseEvidence(items, region) {
  const providerCount = items.filter(
    (item) => item["watch/providers"]?.results?.[region],
  ).length;
  return {
    countrySpecificAirDate: 0,
    regionalWatchProvider: percentage(providerCount, items.length),
  };
}

async function inspectRegion(mediaType, region, sampleSize) {
  const candidates = await fetchCandidates(mediaType, region, sampleSize);
  const enriched = [];

  for (let index = 0; index < candidates.length; index += 4) {
    const batch = candidates.slice(index, index + 4);
    const details = await Promise.all(
      batch.map((candidate) => enrichCandidate(mediaType, candidate.id)),
    );
    enriched.push(...details);
  }

  const titleField = mediaType === "movie" ? "title" : "name";
  const dateField = mediaType === "movie" ? "release_date" : "first_air_date";
  const releaseEvidencePercent =
    mediaType === "movie"
      ? movieReleaseEvidence(enriched, region)
      : tvReleaseEvidence(enriched, region);

  return {
    region,
    mediaType,
    requestedSampleSize: sampleSize,
    returnedSampleSize: enriched.length,
    completenessPercent: {
      title: completeness(enriched, titleField),
      originalLanguage: completeness(enriched, "original_language"),
      overview: completeness(enriched, "overview"),
      posterPath: completeness(enriched, "poster_path"),
      primaryDate: completeness(enriched, dateField),
      originCountries: completeness(enriched, "origin_country"),
    },
    releaseEvidencePercent,
    missingFieldSampleIds: {
      overview: enriched
        .filter((item) => !item.overview)
        .map((item) => item.id),
      posterPath: enriched
        .filter((item) => !item.poster_path)
        .map((item) => item.id),
      primaryDate: enriched
        .filter((item) => !item[dateField])
        .map((item) => item.id),
    },
    sampledIds: enriched.map((item) => item.id),
  };
}

async function inspectKnownPakistaniTitles() {
  const results = [];

  for (const expected of KNOWN_PAKISTANI_TITLES) {
    const response = await tmdb(`/search/${expected.mediaType}`, {
      query: expected.title,
      include_adult: false,
      language: "en-US",
      ...(expected.mediaType === "movie"
        ? { year: expected.year }
        : { first_air_date_year: expected.year }),
    });
    const titleFields =
      expected.mediaType === "movie"
        ? ["title", "original_title"]
        : ["name", "original_name"];
    const normalizedExpected = expected.title.toLocaleLowerCase("en");
    const exactMatch = response.results.find((item) =>
      titleFields.some(
        (field) => item[field]?.toLocaleLowerCase("en") === normalizedExpected,
      ),
    );
    const topCandidate = response.results[0];
    results.push({
      query: expected.title,
      expectedMediaType: expected.mediaType,
      expectedYear: expected.year,
      exactMatch: Boolean(exactMatch),
      tmdbId: exactMatch?.id ?? null,
      matchedTitle: exactMatch?.title ?? exactMatch?.name ?? null,
      originalLanguage: exactMatch?.original_language ?? null,
      firstDate: exactMatch?.release_date ?? exactMatch?.first_air_date ?? null,
      topCandidateWhenNoExactMatch: exactMatch
        ? null
        : (topCandidate?.title ?? topCandidate?.name ?? null),
    });
  }

  return results;
}

async function main() {
  const configuration = await tmdb("/configuration");
  const countries = await tmdb("/configuration/countries");
  const languages = await tmdb("/configuration/languages");
  const authenticationMode = bearerToken ? "bearer-token" : "api-key";

  if (options.verifyOnly) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          authenticationMode,
          imageBaseUrlAvailable: Boolean(configuration.images?.secure_base_url),
          configuredCountries: countries.length,
          configuredLanguages: languages.length,
        },
        null,
        2,
      ),
    );
    return;
  }

  const samples = [];
  for (const region of REGIONS) {
    for (const mediaType of ["movie", "tv"]) {
      process.stderr.write(`Sampling ${mediaType} coverage for ${region}...\n`);
      samples.push(await inspectRegion(mediaType, region, options.sampleSize));
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    methodology: {
      regions: REGIONS,
      window: dateWindow(),
      sampleSizePerRegionAndMediaType: options.sampleSize,
      authenticationMode,
      notes: [
        "Discovery candidates are not treated as canonical release events.",
        "Movie release evidence separates TMDb premiere (1), limited/theatrical (2-3), and digital (4) types.",
        "TV country-specific air-date coverage is recorded as zero because TMDb first-air dates are not country-specific release records; regional provider presence is measured separately.",
        "No API credentials or raw provider payloads are written to this report.",
      ],
    },
    configuration: {
      imageBaseUrlAvailable: Boolean(configuration.images?.secure_base_url),
      configuredCountries: countries.length,
      configuredLanguages: languages.length,
    },
    samples,
    knownPakistaniTitles: await inspectKnownPakistaniTitles(),
  };

  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const outputDirectory = "reports/tmdb";
  const outputPath = `${outputDirectory}/spike-${timestamp}.json`;
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`TMDb data-quality report written to ${outputPath}`);
}

await main();
