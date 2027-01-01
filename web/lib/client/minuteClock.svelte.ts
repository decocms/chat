/** The time now, again each minute, for the times of a list ("5 min", "3 h"). Make it while a component starts. */
export class MinuteClock {
  now = $state(Date.now());
  constructor() {
    $effect(() => {
      const timer = setInterval(() => (this.now = Date.now()), 60_000);
      return () => clearInterval(timer);
    });
  }
}
