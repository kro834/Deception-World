import type { EntryPlayback } from "./entry-playback";
import type { IllusionculumFormKey } from "./illusionculum-saga-artwork";

export type IllusionculumEntryPlayback = EntryPlayback & { readonly form: IllusionculumFormKey };
