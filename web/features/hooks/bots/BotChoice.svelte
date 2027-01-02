<script lang="ts">
  import type { MyBot } from "../botsApi";

  /** A bot that you have in another room. */
  let {
    bot,
    chosen,
    onchoose,
  }: { bot: MyBot; chosen: boolean; onchoose: (bot: MyBot) => void } = $props();
  const uid = $props.id();
  const choose = () => onchoose(bot);
  const rooms = () => bot.rooms.map((room) => room.title).join(", ");
</script>

<button
  type="button"
  data-bot-choice={bot.id}
  aria-pressed={chosen}
  aria-labelledby={`${uid}-name ${uid}-rooms`}
  class="flex cursor-pointer flex-col items-start rounded-lg border border-border bg-transparent px-3 py-2 text-left text-sm aria-pressed:border-primary"
  onclick={choose}
>
  <span id={`${uid}-name`} class="font-medium">{bot.name}</span>
  <span id={`${uid}-rooms`} class="text-xs text-muted-foreground"
    >{rooms()}</span
  >
</button>
