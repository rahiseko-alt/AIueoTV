import React from "react";
import { Composition } from "remotion";
import { AiueoReferrerPromo } from "./AiueoReferrerPromo";
import {
  AiueoOverview60s,
  OVERVIEW_FPS,
  OVERVIEW_TOTAL_FRAMES,
} from "./AiueoOverview60s";

// 127 BPM @ 30fps (1 beat = 14.173f, 1 bar = 56.693f)
// BGM bgm_source.m4a startFrom=569 (18.97s) -> Chorus at 34.07s hits Beat 6 start (frame 453, bar 9)
// 9 beats: 65 + 121 + 121 + 65 + 121 + 122 + 121 + 65 + 85 = 886 frames
// 8 transitions x 8 frames overlap = 64 frames -> 886 - 64 = 822 frames (27.40s at 30fps)
export const TOTAL_DURATION_FRAMES = 822;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="AiueoReferrerPromo"
        component={AiueoReferrerPromo}
        durationInFrames={TOTAL_DURATION_FRAMES}
        fps={30}
        width={1280}
        height={720}
      />
      <Composition
        id="AiueoOverview60s"
        component={AiueoOverview60s}
        durationInFrames={OVERVIEW_TOTAL_FRAMES}
        fps={OVERVIEW_FPS}
        width={1080}
        height={1920}
      />
    </>
  );
};
