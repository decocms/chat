// Storybook also loads a shimmer plugin under the same class name; its no-repeat, right-to-left reversal and reduced-motion reset survive the merge.
export const SHIMMER =
  "bg-[linear-gradient(90deg,color-mix(in_oklab,currentColor_40%,transparent)_38%,currentColor_50%,color-mix(in_oklab,currentColor_40%,transparent)_62%)] bg-[length:250%_100%] bg-clip-text bg-no-repeat [-webkit-text-fill-color:transparent] animate-shimmer rtl:[animation-direction:reverse] motion-reduce:animate-none motion-reduce:bg-none motion-reduce:[-webkit-text-fill-color:currentColor]";
