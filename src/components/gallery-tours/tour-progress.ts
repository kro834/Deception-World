import { GALLERY_TOURS, getGalleryTour } from "./tour-data.ts";

export const TOUR_PROGRESS_KEY = "deception-world.gallery-tour-progress.v1";
export type TourProgress = Readonly<Record<string, { workId: string; updatedAt: number }>>;

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "getItem" | "setItem">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseProgress(raw: string | null): TourProgress {
  // Five short progress records need far less space; reject unexpectedly large payloads.
  if (!raw || raw.length > 16_384) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(value)) return {};

  const progress: Record<string, { workId: string; updatedAt: number }> = {};
  for (const tour of GALLERY_TOURS) {
    if (!Object.hasOwn(value, tour.id)) continue;
    const entry = value[tour.id];
    if (
      !isRecord(entry) ||
      typeof entry.workId !== "string" ||
      !isTimestamp(entry.updatedAt) ||
      !tour.stops.some((stop) => stop.artworkId === entry.workId)
    ) {
      continue;
    }
    progress[tour.id] = { workId: entry.workId, updatedAt: entry.updatedAt };
  }
  return progress;
}

export function readTourProgress(storage: ReadStorage): TourProgress {
  return readTourProgressState(storage).progress;
}

export function wasTourPositionReset(
  event: Pick<StorageEvent, "key" | "oldValue" | "newValue">,
  tourId: string,
) {
  if (event.key === null) return true;
  return event.key === TOUR_PROGRESS_KEY &&
    Object.hasOwn(parseProgress(event.oldValue), tourId) &&
    !Object.hasOwn(parseProgress(event.newValue), tourId);
}

export function readTourProgressState(storage: ReadStorage): {
  progress: TourProgress;
  available: boolean;
} {
  try {
    return { progress: parseProgress(storage.getItem(TOUR_PROGRESS_KEY)), available: true };
  } catch {
    return { progress: {}, available: false };
  }
}

function writeTourProgress(
  storage: WriteStorage,
  tourId: string,
  workId: string,
  now: number,
  recovery?: { hadPosition: boolean },
): TourProgress {
  const tour = getGalleryTour(tourId);
  if (!tour || !tour.stops.some((stop) => stop.artworkId === workId) || !isTimestamp(now)) {
    throw new RangeError("The tour, artwork, or progress timestamp is invalid.");
  }
  // Read at mutation time so progress written by another tab is retained. An unavailable
  // read must throw here, rather than replacing other saved tours with an empty record.
  const existing = parseProgress(storage.getItem(TOUR_PROGRESS_KEY));
  const previous = existing[tourId];
  // A suspended tab can get pageshow before storage (or miss the event).
  // A position that disappeared while suspended was deliberately reset.
  if (recovery && (previous ? previous.updatedAt >= now : recovery.hadPosition)) return existing;
  const next = { ...existing, [tourId]: { workId, updatedAt: now } };
  storage.setItem(TOUR_PROGRESS_KEY, JSON.stringify(next));
  return next;
}

export function saveTourProgress(
  storage: WriteStorage,
  tourId: string,
  workId: string,
  now = Date.now(),
): TourProgress {
  return writeTourProgress(storage, tourId, workId, now);
}

// A delayed retry must not overwrite another tab's newer (or equally timed) visit.
export function recoverTourProgress(
  storage: WriteStorage,
  tourId: string,
  workId: string,
  visitedAt: number,
  hadPosition = false,
): TourProgress {
  return writeTourProgress(storage, tourId, workId, visitedAt, { hadPosition });
}

export function clearTourProgress(storage: WriteStorage, tourId: string): TourProgress {
  if (!getGalleryTour(tourId)) throw new RangeError("The tour is invalid.");
  const progress = { ...parseProgress(storage.getItem(TOUR_PROGRESS_KEY)) };
  delete progress[tourId];
  storage.setItem(TOUR_PROGRESS_KEY, JSON.stringify(progress));
  return progress;
}
