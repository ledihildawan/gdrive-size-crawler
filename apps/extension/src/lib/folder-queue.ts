import { DEFAULTS, Strategy } from './types';

export class FolderQueue {
  #items: string[] = [];
  #head = 0;
  #seen = new Set<string>();

  get size(): number {
    return this.#items.length - this.#head;
  }

  has(id: string): boolean {
    return this.#seen.has(id);
  }

  enqueue(id: string): boolean {
    if (!id || this.#seen.has(id)) return false;
    this.#seen.add(id);
    this.#items.push(id);
    return true;
  }

  dequeue(strategy: Strategy = Strategy.BFS): string | null {
    if (this.size === 0) return null;
    const id =
      strategy === Strategy.DFS
        ? this.#items.pop()
        : this.#items[this.#head++];
    if (!id) return null;

    this.#seen.delete(id);

    if (
      this.#head > DEFAULTS.COMPACT_THRESHOLD &&
      this.#head * 2 >= this.#items.length
    ) {
      this.#items = this.#items.slice(this.#head);
      this.#head = 0;
    }
    return id;
  }

  remove(id: string): boolean {
    if (!this.#seen.has(id)) return false;
    this.#seen.delete(id);
    const next: string[] = [];
    for (let i = this.#head; i < this.#items.length; i++) {
      const item = this.#items[i];
      if (item !== undefined && item !== id) next.push(item);
    }
    this.#items = next;
    this.#head = 0;
    return true;
  }

  prioritize(id: string, strategy: Strategy = Strategy.BFS): boolean {
    if (!this.#seen.has(id)) return false;
    this.remove(id);
    this.#seen.add(id);
    if (strategy === Strategy.DFS) {
      this.#items.push(id);
    } else {
      this.#items.unshift(id);
    }
    return true;
  }

  positionMap(strategy: Strategy = Strategy.BFS): Map<string, number> {
    const positions = new Map<string, number>();
    let rank = 1;
    if (strategy === Strategy.DFS) {
      for (let i = this.#items.length - 1; i >= this.#head; i--) {
        const item = this.#items[i];
        if (item !== undefined) positions.set(item, rank++);
      }
    } else {
      for (let i = this.#head; i < this.#items.length; i++) {
        const item = this.#items[i];
        if (item !== undefined) positions.set(item, rank++);
      }
    }
    return positions;
  }

  toArray(): string[] {
    return this.#items.slice(this.#head);
  }

  load(ids: unknown): void {
    this.clear();
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      if (typeof id === 'string') this.enqueue(id);
    }
  }

  clear(): void {
    this.#items.length = 0;
    this.#head = 0;
    this.#seen.clear();
  }
}
