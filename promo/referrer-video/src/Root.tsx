import React from "react";
import { Composition } from "remotion";
import { AiueoReferrerPromo } from "./AiueoReferrerPromo";

// 9 beats: 72 + 105 + 120 + 84 + 120 + 90 + 108 + 66 + 84 = 849 frames
// 8 transitions x 8 frames overlap = 64 frames -> 849 - 64 = 785 frames (26.17s at 30fps)
export const TOTAL_DURATION_FRAMES = 785;

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="AiueoReferrerPromo"
      component={AiueoReferrerPromo}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={30}
      width={1280}
      height={720}
    />
  );
};
