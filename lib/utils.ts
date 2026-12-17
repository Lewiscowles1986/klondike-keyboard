import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** A random integer in `[min, max)`, from `Math.random` (D1). */
export function getRandomInt(min: number, max: number): number {
  if (min > max) {
    throw Error("Invalid input");
  }
  const minCeiled = Math.ceil(min);
  const maxFloored = Math.floor(max);
  return Math.floor(Math.random() * (maxFloored - minCeiled) + minCeiled);
}

export function getQueryParam(location: Location, name: string): string | null {
  const query = location.search.substring(1);
  const vars = query.split("&");
  for (let i = 0; i < vars.length; i++) {
    const pair = vars[i].split("=");
    if (decodeURIComponent(pair[0]) === name) {
      const returnValue = pair[1];
      return returnValue ? decodeURIComponent(returnValue) : null;
    }
  }
  return null;
}

const RED_SUITS = new Set(['♥', '♦']);

/** True for the two red suits, so card faces and suit glyphs agree on colour. */
export function isRedSuitCard(suit: string): boolean {
  return RED_SUITS.has(suit);
}
