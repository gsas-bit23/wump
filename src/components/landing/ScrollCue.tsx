/** "scroll to play" cue with a CSS-animated tick (static for reduced motion). */
export default function ScrollCue() {
  return (
    <div className="label flex items-center gap-3 text-dust" aria-hidden="true">
      <span className="relative block h-8 w-px overflow-hidden bg-bone/20">
        <span className="scroll-tick absolute left-0 top-0 block h-3 w-px bg-molten" />
      </span>
      scroll to play the dial
    </div>
  );
}
