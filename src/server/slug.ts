import { makeUniqueSlug, slugifyText } from "../slug.js";

export function slugifyTitle(title: string): string {
  return slugifyText(title, "page", 48);
}

export function uniqueSlug(title: string, taken: Iterable<string>): string {
  return makeUniqueSlug(slugifyTitle(title), taken);
}
