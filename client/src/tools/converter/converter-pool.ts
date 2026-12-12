/**
 * File d'attente d'asynchrones avec exécution en parallèle bornée
 * (phase 14) : utilisée pour les conversions (2–3 en parallèle) et les
 * estimations, afin de ne pas saturer le serveur local.
 */
export class ConverterPool {
  private readonly queue: Array<() => Promise<void>> = [];
  private active = 0;

  constructor(private readonly concurrency: number) {}

  /** Ajoute une tâche ; elle démarrera dès qu'un emplacement est libre. */
  add(task: () => Promise<void>): void {
    this.queue.push(task);
    this.pump();
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const task = this.queue.shift();
      if (task === undefined) return;
      this.active += 1;
      void task()
        .catch(() => undefined) // les tâches gèrent leurs erreurs elles-mêmes
        .finally(() => {
          this.active -= 1;
          this.pump();
        });
    }
  }
}