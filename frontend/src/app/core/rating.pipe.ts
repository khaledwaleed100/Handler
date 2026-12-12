import { Pipe, PipeTransform } from '@angular/core';

/** Ratings are stored 1-99 and shown 0-10 with one decimal, like football apps: 73 → "7.3". */
export const rating10 = (value: number | null | undefined, digits = 1) => (value === null || value === undefined ? '–' : (value / 10).toFixed(digits));

@Pipe({ name: 'r10' })
export class Rating10Pipe implements PipeTransform {
  transform = rating10;
}
