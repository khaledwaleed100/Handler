import { Signal, computed, signal } from '@angular/core';

export const PAGE_SIZE = 10;

/** Splits a list into numbered pages. If the list shrinks (a search, a filter) the page moves back with it. */
export class Paged<T> {
  private wanted = signal(1);
  readonly pages: Signal<number>;
  readonly page: Signal<number>;
  readonly items: Signal<T[]>;

  constructor(private list: () => readonly T[], readonly size = PAGE_SIZE) {
    this.pages = computed(() => Math.max(1, Math.ceil(this.list().length / size)));
    this.page = computed(() => Math.min(this.wanted(), this.pages()));
    this.items = computed(() => this.list().slice((this.page() - 1) * size, this.page() * size));
  }

  go(page: number) { this.wanted.set(page); }

  /** Opens the page an item is on. */
  showIndex(index: number) { if (index >= 0) this.go(Math.floor(index / this.size) + 1); }
}
