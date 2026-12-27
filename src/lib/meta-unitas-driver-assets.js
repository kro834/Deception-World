// The movie and its still share one locked 3840×2160 camera.
export const UNITAS_DRIVER = "/meta-unitas-driver-1227.webp";
export const UNITAS_FILM = "/meta-unitas-driver-1227.mp4";
export const UNITAS_FILM_SMALL = "/meta-unitas-driver-1227-960.mp4";
export const UNITAS_DELIVERIES = Object.freeze([UNITAS_DRIVER, UNITAS_FILM, UNITAS_FILM_SMALL]);

// Place the rotor, not the centre of the 16:9 background, on the waist.
// Integer delivery coordinates also keep the transparent still in register.
export const DRIVER_BOX = { x: 218, y: 382, width: 258, height: 145 };
