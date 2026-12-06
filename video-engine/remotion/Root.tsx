import React from "react";
import { Composition } from "remotion";
import { EducationalVideo } from "./EducationalVideo";
import { starterScenes } from "./types";

const duration = starterScenes.reduce((sum, scene) => sum + scene.durationInFrames, 0);

export const RemotionRoot: React.FC = () => (
  <Composition
    id="EducationalVideo"
    component={EducationalVideo}
    durationInFrames={duration}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{ title: "Lecture Studio", scenes: starterScenes }}
  />
);
