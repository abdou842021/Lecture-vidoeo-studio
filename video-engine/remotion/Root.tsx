import React from "react";
import { Composition } from "remotion";
import { EducationalVideo } from "./EducationalVideo";
import { starterScenes, type AspectRatio } from "./types";

const duration = starterScenes.reduce((sum, scene) => sum + scene.durationInFrames, 0);

function dimensionsFor(ratio?: AspectRatio): { width: number; height: number } {
  if (ratio === "9:16") return { width: 1080, height: 1920 };
  if (ratio === "1:1") return { width: 1080, height: 1080 };
  return { width: 1920, height: 1080 };
}

export const RemotionRoot: React.FC = () => (
  <Composition
    id="EducationalVideo"
    component={EducationalVideo}
    durationInFrames={duration}
    calculateMetadata={({ props }) => {
      const dims = dimensionsFor(props.aspectRatio);
      return {
        ...dims,
        durationInFrames: Math.max(
          1,
          props.scenes.reduce((sum, scene) => sum + Math.max(1, scene.durationInFrames), 0)
        )
      };
    }}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ title: "Lecture Studio", aspectRatio: "16:9", scenes: starterScenes }}
  />
);
